/**
 * backend/signers/index.ts
 *
 * Selects the signing backend from `SIGNER_BACKEND`.
 */

import { config, getVaultToken } from '../config';
import { LocalSigner } from './LocalSigner';
import { VaultTransitSigner } from './VaultTransitSigner';
import type { Signer } from './Signer';
import type { VaultAuthOptions } from './VaultTransitSigner';

export type { Signer, SignerBackend } from './Signer';
export { signTransaction } from './Signer';
export { LocalSigner } from './LocalSigner';
export { VaultTransitSigner } from './VaultTransitSigner';
export { PolicyAccountSigner } from '../signer';

/**
 * Build the signer configured by `SIGNER_BACKEND`.
 *
 * - `local` (default): signs with `config.agentKeypair()`.
 *   - `vault`: signs with a HashiCorp Vault transit key. Requires `VAULT_ADDR`,
 *   `VAULT_TRANSIT_KEY` and, depending on `VAULT_AUTH_METHOD`, `VAULT_TOKEN`
 *   (`token`), `VAULT_ROLE_ID` + `VAULT_SECRET_ID_FILE` (`approle`) or
 *   `VAULT_K8S_ROLE` (`kubernetes`). The token is validated by config and
 *   retrieved through its secret accessor rather than stored on `config`.
 */
export function createSigner(): Signer {
  switch (config.SIGNER_BACKEND) {
    case 'vault': {
      const auth = vaultAuth();
      const token = getVaultToken();
      const credentials = auth ? { auth } : token ? { token } : undefined;
      if (!config.VAULT_ADDR || !config.VAULT_TRANSIT_KEY || !credentials) {
        throw new Error(
          'SIGNER_BACKEND=vault requires VAULT_ADDR, VAULT_TRANSIT_KEY and VAULT_TOKEN to be set'
        );
      }
      return new VaultTransitSigner({
        address: config.VAULT_ADDR,
        ...credentials,
        keyName: config.VAULT_TRANSIT_KEY,
        mount: config.VAULT_TRANSIT_MOUNT,
      });
    }

    case 'local':
    default:
      return new LocalSigner(config.agentKeypair());
  }
}

/** The AppRole / Kubernetes login settings, or undefined for a static token. */
function vaultAuth(): VaultAuthOptions | undefined {
  const mount = config.VAULT_AUTH_MOUNT ? { mount: config.VAULT_AUTH_MOUNT } : {};
  switch (config.VAULT_AUTH_METHOD) {
    case 'approle':
      if (!config.VAULT_ROLE_ID || !config.VAULT_SECRET_ID_FILE) {
        throw new Error(
          'VAULT_AUTH_METHOD=approle requires VAULT_ROLE_ID and VAULT_SECRET_ID_FILE to be set'
        );
      }
      return {
        method: 'approle',
        roleId: config.VAULT_ROLE_ID,
        secretIdFile: config.VAULT_SECRET_ID_FILE,
        ...mount,
      };

    case 'kubernetes':
      if (!config.VAULT_K8S_ROLE) {
        throw new Error('VAULT_AUTH_METHOD=kubernetes requires VAULT_K8S_ROLE to be set');
      }
      return {
        method: 'kubernetes',
        role: config.VAULT_K8S_ROLE,
        ...(config.VAULT_K8S_JWT_FILE ? { jwtFile: config.VAULT_K8S_JWT_FILE } : {}),
        ...mount,
      };

    case 'token':
    default:
      return undefined;
  }
}
