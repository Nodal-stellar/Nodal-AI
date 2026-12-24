/**
 * backend/explorer.ts
 *
 * Block-explorer URL builders (stellar.expert). Kept free of config/logger
 * imports so CLIs (e.g. `npm run demo`) can use it without loading agent config.
 */

/** Network names as configured in STELLAR_NETWORK. */
export type ExplorerNetwork = 'testnet' | 'mainnet' | 'futurenet';

const EXPLORER_BASE = 'https://stellar.expert/explorer';

/** stellar.expert path segment per network; futurenet is not indexed. */
const EXPLORER_SEGMENT: Record<ExplorerNetwork, string | null> = {
  testnet: 'testnet',
  mainnet: 'public',
  futurenet: null,
};

const TX_HASH_RE = /^[0-9a-f]{64}$/i;
const ACCOUNT_RE = /^G[A-Z2-7]{55}$/;
const CONTRACT_RE = /^C[A-Z2-7]{55}$/;

function base(network: string): string | null {
  const segment = EXPLORER_SEGMENT[network as ExplorerNetwork];
  return segment ? `${EXPLORER_BASE}/${segment}` : null;
}

/**
 * Explorer URL for a transaction hash, or `null` when the network has no
 * explorer or the hash is not a 64-char hex string.
 */
export function explorerTxUrl(network: string, txHash: string | undefined | null): string | null {
  const root = base(network);
  if (!root || !txHash || !TX_HASH_RE.test(txHash)) return null;
  return `${root}/tx/${txHash.toLowerCase()}`;
}

/** Explorer URL for a G… account or C… contract address, or `null`. */
export function explorerAccountUrl(network: string, address: string): string | null {
  const root = base(network);
  if (!root) return null;
  if (ACCOUNT_RE.test(address)) return `${root}/account/${address}`;
  if (CONTRACT_RE.test(address)) return `${root}/contract/${address}`;
  return null;
}

export interface ExplorerLinks {
  /** Link for the result's `txHash`, when present. */
  explorerUrl?: string;
  /** Links for every hash in `txHashes` (batch payments), in order. */
  explorerUrls?: string[];
}

/**
 * Explorer links for a task result's `data`: `txHash` → `explorerUrl`,
 * `txHashes[]` → `explorerUrls` (first one also becomes `explorerUrl`).
 * Returns `{}` when there is nothing linkable.
 */
export function explorerLinksFor(network: string, data: unknown): ExplorerLinks {
  if (data === null || typeof data !== 'object') return {};
  const d = data as { txHash?: unknown; txHashes?: unknown };
  const links: ExplorerLinks = {};

  if (typeof d.txHash === 'string') {
    const url = explorerTxUrl(network, d.txHash);
    if (url) links.explorerUrl = url;
  }

  if (Array.isArray(d.txHashes)) {
    const urls = d.txHashes
      .map((h) => (typeof h === 'string' ? explorerTxUrl(network, h) : null))
      .filter((u): u is string => u !== null);
    if (urls.length > 0) {
      links.explorerUrls = urls;
      links.explorerUrl ??= urls[0];
    }
  }

  return links;
}
