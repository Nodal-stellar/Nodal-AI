import { describe, it, expect } from 'vitest';
import { explorerTxUrl, explorerAccountUrl, explorerLinksFor } from '../backend/explorer';

const HASH = 'a'.repeat(64);
const HASH2 = 'b'.repeat(64);
const ACCOUNT = 'GA' + 'A'.repeat(54);
const CONTRACT = 'CA' + 'A'.repeat(54);

describe('explorerTxUrl', () => {
  it('builds testnet links', () => {
    expect(explorerTxUrl('testnet', HASH)).toBe(
      `https://stellar.expert/explorer/testnet/tx/${HASH}`
    );
  });

  it('builds mainnet links on the public network', () => {
    expect(explorerTxUrl('mainnet', HASH)).toBe(
      `https://stellar.expert/explorer/public/tx/${HASH}`
    );
  });

  it('lower-cases the hash', () => {
    expect(explorerTxUrl('testnet', HASH.toUpperCase())).toBe(
      `https://stellar.expert/explorer/testnet/tx/${HASH}`
    );
  });

  it('returns null for futurenet, unknown networks and bad hashes', () => {
    expect(explorerTxUrl('futurenet', HASH)).toBeNull();
    expect(explorerTxUrl('devnet', HASH)).toBeNull();
    expect(explorerTxUrl('testnet', 'mock_tx_hash')).toBeNull();
    expect(explorerTxUrl('testnet', `${HASH}/../evil`)).toBeNull();
    expect(explorerTxUrl('testnet', undefined)).toBeNull();
  });
});

describe('explorerAccountUrl', () => {
  it('links accounts and contracts', () => {
    expect(explorerAccountUrl('testnet', ACCOUNT)).toBe(
      `https://stellar.expert/explorer/testnet/account/${ACCOUNT}`
    );
    expect(explorerAccountUrl('mainnet', CONTRACT)).toBe(
      `https://stellar.expert/explorer/public/contract/${CONTRACT}`
    );
  });

  it('rejects anything else', () => {
    expect(explorerAccountUrl('testnet', 'not-an-address')).toBeNull();
    expect(explorerAccountUrl('futurenet', ACCOUNT)).toBeNull();
  });
});

describe('explorerLinksFor', () => {
  it('links a single txHash', () => {
    expect(explorerLinksFor('testnet', { txHash: HASH, ledger: 1 })).toEqual({
      explorerUrl: `https://stellar.expert/explorer/testnet/tx/${HASH}`,
    });
  });

  it('links every hash of a batch and uses the first as explorerUrl', () => {
    const links = explorerLinksFor('mainnet', { txHashes: [HASH, HASH2], ledger: 1 });
    expect(links.explorerUrls).toEqual([
      `https://stellar.expert/explorer/public/tx/${HASH}`,
      `https://stellar.expert/explorer/public/tx/${HASH2}`,
    ]);
    expect(links.explorerUrl).toBe(links.explorerUrls![0]);
  });

  it('returns nothing for results without a hash', () => {
    expect(explorerLinksFor('testnet', { balances: {} })).toEqual({});
    expect(explorerLinksFor('testnet', null)).toEqual({});
    expect(explorerLinksFor('testnet', 'x')).toEqual({});
    expect(explorerLinksFor('futurenet', { txHash: HASH })).toEqual({});
  });
});
