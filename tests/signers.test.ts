/**
 * tests/signers.test.ts
 *
 * Tests for the pluggable signer backends (#741). The Vault transit API is
 * mocked at the HTTP layer with a real Ed25519 keypair standing in for the
 * key held inside Vault, so signatures are verified end-to-end.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import axios from 'axios';
import { mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  Account,
  Asset,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { createSigner, LocalSigner, signTransaction, VaultTransitSigner } from '../backend/signers';

vi.mock('axios');

const { mockConfig } = vi.hoisted(() => ({
  mockConfig: {
    SIGNER_BACKEND: 'local' as 'local' | 'vault',
    VAULT_ADDR: undefined as string | undefined,
    VAULT_TRANSIT_MOUNT: 'transit',
    VAULT_TRANSIT_KEY: undefined as string | undefined,
    VAULT_AUTH_METHOD: 'token' as 'token' | 'approle' | 'kubernetes',
    VAULT_ROLE_ID: undefined as string | undefined,
    VAULT_SECRET_ID_FILE: undefined as string | undefined,
    VAULT_K8S_ROLE: undefined as string | undefined,
    agentKeypair: (): unknown => undefined,
  },
}));

vi.mock('../backend/config', () => ({
  config: mockConfig,
  getVaultToken: () => process.env.VAULT_TOKEN,
}));

const VAULT_ADDR = 'https://vault.example.com:8200';
const VAULT_TOKEN = 'hvs.test-token';
const KEY_NAME = 'nodal-agent';

function buildTx(source: string) {
  return new TransactionBuilder(new Account(source, '100'), {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(
      Operation.payment({
        destination: Keypair.random().publicKey(),
        asset: Asset.native(),
        amount: '1',
      })
    )
    .setTimeout(30)
    .build();
}

/** Route axios calls to a fake Vault transit engine backed by `vaultKey`. */
function mockVault(vaultKey: Keypair, keyType = 'ed25519') {
  vi.mocked(axios.get).mockResolvedValue({
    data: {
      data: {
        type: keyType,
        latest_version: 1,
        keys: { '1': { public_key: vaultKey.rawPublicKey().toString('base64') } },
      },
    },
  } as any);

  vi.mocked(axios.post).mockImplementation((async (_url: string, body: any) => {
    const signature = vaultKey.sign(Buffer.from(body.input, 'base64'));
    return { data: { data: { signature: `vault:v1:${signature.toString('base64')}` } } };
  }) as any);
}

describe('LocalSigner', () => {
  it('signs with the wrapped keypair', async () => {
    const keypair = Keypair.random();
    const signer = new LocalSigner(keypair);
    const tx = buildTx(keypair.publicKey());

    await signTransaction(signer, tx);

    expect(signer.backend).toBe('local');
    expect(await signer.publicKey()).toBe(keypair.publicKey());
    expect(tx.signatures).toHaveLength(1);
    expect(keypair.verify(tx.hash(), tx.signatures[0]!.signature())).toBe(true);
  });
});

describe('VaultTransitSigner', () => {
  let vaultKey: Keypair;
  let signer: VaultTransitSigner;

  beforeEach(() => {
    vi.clearAllMocks();
    vaultKey = Keypair.random();
    mockVault(vaultKey);
    signer = new VaultTransitSigner({ address: VAULT_ADDR, token: VAULT_TOKEN, keyName: KEY_NAME });
  });

  it('derives the Stellar G-address from the Vault public key', async () => {
    expect(await signer.publicKey()).toBe(vaultKey.publicKey());
    expect(axios.get).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/transit/keys/${KEY_NAME}`,
      expect.objectContaining({ headers: { 'X-Vault-Token': VAULT_TOKEN } })
    );
  });

  it('caches the public key after the first lookup', async () => {
    await signer.publicKey();
    await signer.publicKey();

    // Other GETs (the token lookup-self) are not key lookups.
    const keyLookups = vi.mocked(axios.get).mock.calls.filter(([url]) => url.includes('/keys/'));
    expect(keyLookups).toHaveLength(1);
  });

  it('signs a transaction hash through Vault and attaches a valid signature', async () => {
    const tx = buildTx(vaultKey.publicKey());

    await signTransaction(signer, tx);

    expect(axios.post).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/transit/sign/${KEY_NAME}`,
      { input: tx.hash().toString('base64') },
      expect.objectContaining({ headers: { 'X-Vault-Token': VAULT_TOKEN } })
    );
    expect(tx.signatures).toHaveLength(1);
    expect(vaultKey.verify(tx.hash(), tx.signatures[0]!.signature())).toBe(true);
  });

  it('uses a custom transit mount path', async () => {
    const custom = new VaultTransitSigner({
      address: `${VAULT_ADDR}/`,
      token: VAULT_TOKEN,
      keyName: KEY_NAME,
      mount: '/stellar-transit/',
    });

    await custom.sign(Buffer.alloc(32));

    expect(axios.post).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/stellar-transit/sign/${KEY_NAME}`,
      expect.anything(),
      expect.anything()
    );
  });

  it('rejects a transit key that is not ed25519', async () => {
    mockVault(vaultKey, 'ecdsa-p256');

    await expect(signer.publicKey()).rejects.toThrow(/requires "ed25519"/);
  });

  it('rejects a malformed signature from Vault', async () => {
    vi.mocked(axios.post).mockResolvedValue({
      data: { data: { signature: 'vault:v1:AAAA' } },
    } as any);

    await expect(signer.sign(Buffer.alloc(32))).rejects.toThrow(/malformed signature/);
  });

  it('fails signTransaction when the Vault key does not match the signature', async () => {
    const otherKey = Keypair.random();
    vi.mocked(axios.post).mockImplementation((async (_url: string, body: any) => {
      const signature = otherKey.sign(Buffer.from(body.input, 'base64'));
      return { data: { data: { signature: `vault:v1:${signature.toString('base64')}` } } };
    }) as any);

    await expect(signTransaction(signer, buildTx(vaultKey.publicKey()))).rejects.toThrow();
  });
});

describe('createSigner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConfig.SIGNER_BACKEND = 'local';
    mockConfig.VAULT_ADDR = undefined;
    mockConfig.VAULT_TRANSIT_KEY = undefined;
    mockConfig.VAULT_AUTH_METHOD = 'token';
    mockConfig.VAULT_ROLE_ID = undefined;
    mockConfig.VAULT_SECRET_ID_FILE = undefined;
    mockConfig.VAULT_K8S_ROLE = undefined;
    delete process.env.VAULT_TOKEN;
  });

  it('returns a LocalSigner by default', () => {
    const keypair = Keypair.random();
    mockConfig.agentKeypair = () => keypair;

    const signer = createSigner();

    expect(signer).toBeInstanceOf(LocalSigner);
    expect(signer.backend).toBe('local');
  });

  it('returns a VaultTransitSigner when SIGNER_BACKEND=vault', async () => {
    const vaultKey = Keypair.random();
    mockVault(vaultKey);
    mockConfig.SIGNER_BACKEND = 'vault';
    mockConfig.VAULT_ADDR = VAULT_ADDR;
    mockConfig.VAULT_TRANSIT_KEY = KEY_NAME;
    process.env.VAULT_TOKEN = VAULT_TOKEN;

    const signer = createSigner();

    expect(signer).toBeInstanceOf(VaultTransitSigner);
    expect(await signer.publicKey()).toBe(vaultKey.publicKey());
  });

  it('throws when the vault backend is missing settings', () => {
    mockConfig.SIGNER_BACKEND = 'vault';
    mockConfig.VAULT_ADDR = VAULT_ADDR;

    expect(() => createSigner()).toThrow(/requires VAULT_ADDR, VAULT_TRANSIT_KEY and VAULT_TOKEN/);
  });

  it('logs in with AppRole when VAULT_AUTH_METHOD=approle, without VAULT_TOKEN', async () => {
    const vaultKey = Keypair.random();
    mockVaultAuth(vaultKey);
    const secretIdFile = join(mkdtempSync(join(tmpdir(), 'nodal-vault-')), 'secret-id');
    writeFileSync(secretIdFile, 'secret-123');
    mockConfig.SIGNER_BACKEND = 'vault';
    mockConfig.VAULT_ADDR = VAULT_ADDR;
    mockConfig.VAULT_TRANSIT_KEY = KEY_NAME;
    mockConfig.VAULT_AUTH_METHOD = 'approle';
    mockConfig.VAULT_ROLE_ID = 'role-abc';
    mockConfig.VAULT_SECRET_ID_FILE = secretIdFile;

    const signer = createSigner();

    expect(await signer.publicKey()).toBe(vaultKey.publicKey());
    expect(axios.post).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/auth/approle/login`,
      { role_id: 'role-abc', secret_id: 'secret-123' },
      expect.anything()
    );
  });

  it('throws when AppRole auth is missing its role ID or secret ID file', () => {
    mockConfig.SIGNER_BACKEND = 'vault';
    mockConfig.VAULT_ADDR = VAULT_ADDR;
    mockConfig.VAULT_TRANSIT_KEY = KEY_NAME;
    mockConfig.VAULT_AUTH_METHOD = 'approle';

    expect(() => createSigner()).toThrow(/requires VAULT_ROLE_ID and VAULT_SECRET_ID_FILE/);
  });

  it('throws when Kubernetes auth is missing its role', () => {
    mockConfig.SIGNER_BACKEND = 'vault';
    mockConfig.VAULT_ADDR = VAULT_ADDR;
    mockConfig.VAULT_TRANSIT_KEY = KEY_NAME;
    mockConfig.VAULT_AUTH_METHOD = 'kubernetes';

    expect(() => createSigner()).toThrow(/requires VAULT_K8S_ROLE/);
  });
});

/**
 * Fake Vault with auth endpoints. Logins hand out `hvs.login-<n>` tokens with
 * a `lease`-second TTL. Returns the log of requests and the token each used.
 */
function mockVaultAuth(vaultKey: Keypair, lease = 3600) {
  const calls: { url: string; token: string | undefined }[] = [];
  let logins = 0;

  vi.mocked(axios.get).mockImplementation((async (url: string, opts: any) => {
    calls.push({ url, token: opts?.headers?.['X-Vault-Token'] });
    if (url.endsWith('/auth/token/lookup-self')) {
      return { data: { data: { ttl: lease, renewable: true } } };
    }
    return {
      data: {
        data: {
          type: 'ed25519',
          latest_version: 1,
          keys: { '1': { public_key: vaultKey.rawPublicKey().toString('base64') } },
        },
      },
    };
  }) as any);

  vi.mocked(axios.post).mockImplementation((async (url: string, body: any, opts: any) => {
    const token = opts?.headers?.['X-Vault-Token'];
    calls.push({ url, token });
    if (url.endsWith('/login')) {
      logins += 1;
      return {
        data: {
          auth: { client_token: `hvs.login-${logins}`, lease_duration: lease, renewable: true },
        },
      };
    }
    if (url.endsWith('/auth/token/renew-self')) {
      return { data: { auth: { client_token: token, lease_duration: lease, renewable: true } } };
    }
    const signature = vaultKey.sign(Buffer.from(body.input, 'base64'));
    return { data: { data: { signature: `vault:v1:${signature.toString('base64')}` } } };
  }) as any);

  return calls;
}

describe('VaultTransitSigner auth and token renewal', () => {
  const START = new Date('2026-01-01T00:00:00Z').getTime();
  let vaultKey: Keypair;
  let secretIdFile: string;

  const appRoleSigner = () =>
    new VaultTransitSigner({
      address: VAULT_ADDR,
      keyName: KEY_NAME,
      auth: { method: 'approle', roleId: 'role-abc', secretIdFile },
    });
  const callsTo = (calls: { url: string; token: string | undefined }[], suffix: string) =>
    calls.filter((c) => c.url.endsWith(suffix));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(START);
    vaultKey = Keypair.random();
    secretIdFile = join(mkdtempSync(join(tmpdir(), 'nodal-vault-')), 'secret-id');
    writeFileSync(secretIdFile, 'secret-123\n');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('requires a token or an auth method', () => {
    expect(() => new VaultTransitSigner({ address: VAULT_ADDR, keyName: KEY_NAME })).toThrow(
      /token or an auth method/
    );
  });

  it('logs in with AppRole, reading the secret ID from its file', async () => {
    const calls = mockVaultAuth(vaultKey);

    expect(await appRoleSigner().publicKey()).toBe(vaultKey.publicKey());

    expect(axios.post).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/auth/approle/login`,
      { role_id: 'role-abc', secret_id: 'secret-123' },
      expect.anything()
    );
    expect(calls.at(-1)).toEqual({
      url: `${VAULT_ADDR}/v1/transit/keys/${KEY_NAME}`,
      token: 'hvs.login-1',
    });
  });

  it('logs in with Kubernetes auth on a custom mount', async () => {
    const calls = mockVaultAuth(vaultKey);
    const jwtFile = join(mkdtempSync(join(tmpdir(), 'nodal-vault-')), 'token');
    writeFileSync(jwtFile, 'sa-jwt');
    const signer = new VaultTransitSigner({
      address: VAULT_ADDR,
      keyName: KEY_NAME,
      auth: { method: 'kubernetes', role: 'nodal-agent', jwtFile, mount: 'k8s-prod' },
    });

    expect(await signer.sign(Buffer.alloc(32))).toHaveLength(64);

    expect(axios.post).toHaveBeenCalledWith(
      `${VAULT_ADDR}/v1/auth/k8s-prod/login`,
      { role: 'nodal-agent', jwt: 'sa-jwt' },
      expect.anything()
    );
    expect(calls.at(-1)!.token).toBe('hvs.login-1');
  });

  it('renews the token once two thirds of its TTL have passed, before it expires', async () => {
    const calls = mockVaultAuth(vaultKey, 3600);
    const signer = appRoleSigner();

    await signer.sign(Buffer.alloc(32));
    vi.setSystemTime(START + 2_399_000);
    await signer.sign(Buffer.alloc(32));
    expect(callsTo(calls, '/auth/token/renew-self')).toHaveLength(0);

    vi.setSystemTime(START + 2_401_000);
    await signer.sign(Buffer.alloc(32));

    expect(callsTo(calls, '/auth/token/renew-self')).toEqual([
      { url: `${VAULT_ADDR}/v1/auth/token/renew-self`, token: 'hvs.login-1' },
    ]);
    // Renewed right before the sign request, without a second login.
    const renewIndex = calls.findIndex((c) => c.url.endsWith('/auth/token/renew-self'));
    expect(calls[renewIndex + 1]!.url).toBe(`${VAULT_ADDR}/v1/transit/sign/${KEY_NAME}`);
    expect(callsTo(calls, '/login')).toHaveLength(1);

    // The renewal restarts the clock: no further renewal until 2/3 of the new TTL.
    vi.setSystemTime(START + 2_401_000 + 2_000_000);
    await signer.sign(Buffer.alloc(32));
    expect(callsTo(calls, '/auth/token/renew-self')).toHaveLength(1);
  });

  it('renews a static token using the TTL reported by lookup-self', async () => {
    const calls = mockVaultAuth(vaultKey, 1800);
    const signer = new VaultTransitSigner({
      address: VAULT_ADDR,
      token: VAULT_TOKEN,
      keyName: KEY_NAME,
    });

    await signer.sign(Buffer.alloc(32));
    expect(calls[0]).toEqual({
      url: `${VAULT_ADDR}/v1/auth/token/lookup-self`,
      token: VAULT_TOKEN,
    });

    vi.setSystemTime(START + 1_201_000);
    await signer.sign(Buffer.alloc(32));

    expect(callsTo(calls, '/auth/token/renew-self')).toEqual([
      { url: `${VAULT_ADDR}/v1/auth/token/renew-self`, token: VAULT_TOKEN },
    ]);
  });

  it('logs in again instead of renewing a token that has already expired', async () => {
    const calls = mockVaultAuth(vaultKey, 3600);
    const signer = appRoleSigner();

    await signer.sign(Buffer.alloc(32));
    vi.setSystemTime(START + 3_601_000);
    await signer.sign(Buffer.alloc(32));

    expect(callsTo(calls, '/auth/token/renew-self')).toHaveLength(0);
    expect(callsTo(calls, '/login')).toHaveLength(2);
    expect(calls.at(-1)!.token).toBe('hvs.login-2');
  });

  it('logs in again and retries once when Vault answers 403', async () => {
    const calls = mockVaultAuth(vaultKey);
    const fakeVault = vi.mocked(axios.post).getMockImplementation()!;
    let rejected = false;
    vi.mocked(axios.post).mockImplementation((async (url: string, body: any, opts: any) => {
      if (url.includes('/transit/sign/') && !rejected) {
        rejected = true;
        calls.push({ url, token: opts?.headers?.['X-Vault-Token'] });
        throw Object.assign(new Error('permission denied'), { response: { status: 403 } });
      }
      return fakeVault(url, body, opts);
    }) as any);

    expect(await appRoleSigner().sign(Buffer.alloc(32))).toHaveLength(64);

    expect(callsTo(calls, '/login')).toHaveLength(2);
    expect(callsTo(calls, `/transit/sign/${KEY_NAME}`).map((c) => c.token)).toEqual([
      'hvs.login-1',
      'hvs.login-2',
    ]);
  });

  it('does not log in again on 403 when using a static token', async () => {
    mockVaultAuth(vaultKey);
    vi.mocked(axios.post).mockRejectedValue(
      Object.assign(new Error('permission denied'), { response: { status: 403 } })
    );
    const signer = new VaultTransitSigner({
      address: VAULT_ADDR,
      token: VAULT_TOKEN,
      keyName: KEY_NAME,
    });

    await expect(signer.sign(Buffer.alloc(32))).rejects.toThrow(/permission denied/);
  });
});
