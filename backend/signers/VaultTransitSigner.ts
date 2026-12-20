/**
 * backend/signers/VaultTransitSigner.ts
 *
 * Signer backed by a HashiCorp Vault transit `ed25519` key.
 *
 * The private key is generated inside Vault and never exported — the agent only
 * sends the 32-byte transaction hash to `POST /v1/<mount>/sign/<key>` and gets
 * the signature back. The public key is read once from
 * `GET /v1/<mount>/keys/<key>` and cached.
 *
 * The Vault token is either a static token or obtained by logging in with
 * AppRole or Kubernetes auth. Tokens with a known TTL are renewed once two
 * thirds of it have passed; a token from a login is replaced by logging in
 * again when it can no longer be renewed or when Vault answers 403.
 */

import { readFile } from 'fs/promises';
import axios from 'axios';
import { StrKey } from '@stellar/stellar-sdk';
import { createLogger } from '../utils/logger';
import type { Signer } from './Signer';

const log = createLogger('vault-transit-signer');

/** Default service account token path inside a Kubernetes pod. */
export const DEFAULT_K8S_JWT_FILE = '/var/run/secrets/kubernetes.io/serviceaccount/token';

/** How the signer obtains a Vault token when no static token is given. */
export type VaultAuthOptions =
  | {
      method: 'approle';
      /** AppRole role ID. */
      roleId: string;
      /** File holding the AppRole secret ID. Read again on every login. */
      secretIdFile: string;
      /** Mount path of the AppRole auth method. Defaults to `approle`. */
      mount?: string;
    }
  | {
      method: 'kubernetes';
      /** Vault role bound to the pod's service account. */
      role: string;
      /** Service account JWT file. Defaults to {@link DEFAULT_K8S_JWT_FILE}. */
      jwtFile?: string;
      /** Mount path of the Kubernetes auth method. Defaults to `kubernetes`. */
      mount?: string;
    };

export interface VaultTransitSignerOptions {
  /** Vault server address, e.g. `https://vault.example.com:8200`. */
  address: string;
  /**
   * Static Vault token with `update` on sign/<key> and `read` on keys/<key>.
   * Required unless `auth` is set.
   */
  token?: string;
  /** Log in with AppRole or Kubernetes auth instead of using a static token. */
  auth?: VaultAuthOptions;
  /** Name of the transit key (must be type `ed25519`). */
  keyName: string;
  /** Mount path of the transit secrets engine. Defaults to `transit`. */
  mount?: string;
  /** Per-request timeout in milliseconds. Defaults to 10 000. */
  timeoutMs?: number;
}

interface VaultKeyResponse {
  data: {
    type: string;
    latest_version: number;
    keys: Record<string, { public_key?: string }>;
  };
}

interface VaultSignResponse {
  data: { signature: string };
}

interface VaultAuthResponse {
  auth: { client_token: string; lease_duration: number; renewable: boolean };
}

interface VaultLookupSelfResponse {
  data?: { ttl?: number; renewable?: boolean };
}

export class VaultTransitSigner implements Signer {
  readonly backend = 'vault' as const;
  private readonly address: string;
  private readonly baseUrl: string;
  private readonly auth: VaultAuthOptions | undefined;
  private readonly keyName: string;
  private readonly timeoutMs: number;
  private cachedPublicKey: string | null = null;

  private token: string | null;
  /** Whether the current token's TTL has been read (from a login or lookup-self). */
  private leaseKnown = false;
  private renewable = false;
  /** TTL granted by the last login, lookup or renewal, in seconds. */
  private leaseSeconds = 0;
  /** Epoch ms after which the token is renewed; null when it never expires. */
  private renewAt: number | null = null;
  /** Epoch ms at which the token expires; null when it never expires. */
  private expiresAt: number | null = null;
  /** In-flight login or renewal, shared by concurrent callers. */
  private refreshing: Promise<void> | null = null;

  constructor(options: VaultTransitSignerOptions) {
    if (!options.token && !options.auth) {
      throw new Error('VaultTransitSigner requires either a token or an auth method');
    }
    const mount = (options.mount ?? 'transit').replace(/^\/+|\/+$/g, '');
    this.address = options.address.replace(/\/+$/, '');
    this.baseUrl = `${this.address}/v1/${mount}`;
    this.token = options.token ?? null;
    this.auth = options.auth;
    this.keyName = options.keyName;
    this.timeoutMs = options.timeoutMs ?? 10_000;
  }

  async publicKey(): Promise<string> {
    if (this.cachedPublicKey) return this.cachedPublicKey;

    const res = await this.withToken((headers) =>
      axios.get<VaultKeyResponse>(`${this.baseUrl}/keys/${encodeURIComponent(this.keyName)}`, {
        headers,
        timeout: this.timeoutMs,
      })
    );

    const { type, latest_version: latestVersion, keys } = res.data.data;
    if (type !== 'ed25519') {
      throw new Error(
        `Vault transit key "${this.keyName}" is type "${type}"; Stellar requires "ed25519"`
      );
    }

    const encoded = keys[String(latestVersion)]?.public_key;
    if (!encoded) {
      throw new Error(
        `Vault transit key "${this.keyName}" has no public key for its latest version`
      );
    }

    const raw = Buffer.from(encoded, 'base64');
    if (raw.length !== 32) {
      throw new Error(`Vault transit key "${this.keyName}" returned a malformed public key`);
    }

    this.cachedPublicKey = StrKey.encodeEd25519PublicKey(raw);
    log.info({ keyName: this.keyName, publicKey: this.cachedPublicKey }, 'Vault signer key loaded');
    return this.cachedPublicKey;
  }

  async sign(data: Buffer): Promise<Buffer> {
    const res = await this.withToken((headers) =>
      axios.post<VaultSignResponse>(
        `${this.baseUrl}/sign/${encodeURIComponent(this.keyName)}`,
        { input: data.toString('base64') },
        { headers, timeout: this.timeoutMs }
      )
    );

    // Vault returns `vault:v<version>:<base64 signature>`.
    const signature = res.data.data.signature;
    const encoded = signature.slice(signature.lastIndexOf(':') + 1);
    const raw = Buffer.from(encoded, 'base64');
    if (raw.length !== 64) {
      throw new Error(`Vault transit key "${this.keyName}" returned a malformed signature`);
    }
    return raw;
  }

  /**
   * Run `send` with a valid token. A 403 from Vault on a token obtained by
   * login means it was revoked or expired early: log in again and retry once.
   */
  private async withToken<T>(send: (headers: Record<string, string>) => Promise<T>): Promise<T> {
    const token = await this.ensureToken();
    try {
      return await send({ 'X-Vault-Token': token });
    } catch (err) {
      const status = (err as { response?: { status?: number } } | null)?.response?.status;
      if (!this.auth || status !== 403) throw err;
      log.warn({ method: this.auth.method }, 'Vault rejected the token (403); logging in again');
      await this.refresh(() => this.login());
      return send({ 'X-Vault-Token': this.token as string });
    }
  }

  private async ensureToken(): Promise<string> {
    if (!this.token) {
      await this.refresh(() => this.login());
    } else if (!this.leaseKnown) {
      await this.refresh(() => this.lookupSelf());
    } else if (this.renewAt !== null && Date.now() >= this.renewAt) {
      await this.refresh(() => this.renewOrLogin());
    }
    return this.token as string;
  }

  /** Serialise token refreshes so concurrent requests share one login/renewal. */
  private async refresh(action: () => Promise<void>): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = action().finally(() => {
        this.refreshing = null;
      });
    }
    await this.refreshing;
  }

  private setLease(leaseSeconds: number | undefined, renewable: boolean | undefined): void {
    this.leaseKnown = true;
    this.renewable = renewable === true;
    this.leaseSeconds = leaseSeconds ?? 0;
    if (!leaseSeconds || leaseSeconds <= 0) {
      // TTL 0 means the token does not expire (e.g. a root token).
      this.renewAt = null;
      this.expiresAt = null;
      return;
    }
    const now = Date.now();
    this.expiresAt = now + leaseSeconds * 1000;
    this.renewAt = now + Math.floor((leaseSeconds * 1000 * 2) / 3);
  }

  private async login(): Promise<void> {
    if (!this.auth) throw new Error('No Vault auth method configured to log in with');

    let path: string;
    let body: Record<string, string>;
    if (this.auth.method === 'approle') {
      const secretId = (await readFile(this.auth.secretIdFile, 'utf8')).trim();
      path = this.auth.mount ?? 'approle';
      body = { role_id: this.auth.roleId, secret_id: secretId };
    } else {
      const jwt = (await readFile(this.auth.jwtFile ?? DEFAULT_K8S_JWT_FILE, 'utf8')).trim();
      path = this.auth.mount ?? 'kubernetes';
      body = { role: this.auth.role, jwt };
    }

    const res = await axios.post<VaultAuthResponse>(
      `${this.address}/v1/auth/${path.replace(/^\/+|\/+$/g, '')}/login`,
      body,
      { timeout: this.timeoutMs }
    );
    const { client_token: clientToken, lease_duration: lease, renewable } = res.data.auth;
    this.token = clientToken;
    this.setLease(lease, renewable);
    log.info({ method: this.auth.method, leaseSeconds: lease }, 'Logged in to Vault');
  }

  /** Read the TTL of a static token so it can be renewed before it expires. */
  private async lookupSelf(): Promise<void> {
    try {
      const res = await axios.get<VaultLookupSelfResponse>(
        `${this.address}/v1/auth/token/lookup-self`,
        { headers: { 'X-Vault-Token': this.token as string }, timeout: this.timeoutMs }
      );
      this.setLease(res.data?.data?.ttl, res.data?.data?.renewable);
    } catch (err) {
      // Without lookup-self permission the token is used as is, without renewal.
      log.warn({ err }, 'Could not look up the Vault token TTL; it will not be renewed');
      this.setLease(undefined, false);
    }
  }

  private async renewOrLogin(): Promise<void> {
    const expired = this.expiresAt !== null && Date.now() >= this.expiresAt;
    if (this.renewable && !expired) {
      try {
        const res = await axios.post<VaultAuthResponse>(
          `${this.address}/v1/auth/token/renew-self`,
          {},
          { headers: { 'X-Vault-Token': this.token as string }, timeout: this.timeoutMs }
        );
        const { lease_duration: lease, renewable } = res.data.auth;
        // A token near its max TTL is only renewed for the time it has left;
        // log in again instead of renewing a dying token over and over.
        if (!this.auth || lease >= this.leaseSeconds) {
          this.setLease(lease, renewable);
          log.info({ leaseSeconds: lease }, 'Renewed Vault token');
          return;
        }
      } catch (err) {
        log.warn({ err }, 'Vault token renewal failed');
      }
    }

    if (this.auth) {
      await this.login();
      return;
    }
    // A static token that cannot be renewed is used until Vault rejects it.
    this.renewAt = null;
  }
}
