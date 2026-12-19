/**
 * Everything that touches Stellar. The network is a constant, not configuration:
 * transactions are signed for the testnet passphrase, so mainnet would reject
 * them even if they reached it.
 */

import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
} from '@stellar/stellar-sdk';
import { FRIEND, type Step } from './planner';

const HORIZON_URL = 'https://horizon-testnet.stellar.org';
const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const TX_TIMEOUT_SECONDS = 60;

/** The throwaway accounts of one visitor. Kept in memory only. */
export interface Wallet {
  agent: Keypair;
  friend: Keypair;
}

export interface Testnet {
  createWallet(): Promise<Wallet>;
  /** Pays every step in one transaction and returns its hash. */
  pay(wallet: Wallet, steps: Step[]): Promise<string>;
}

async function fund(publicKey: string): Promise<void> {
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(publicKey)}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Friendbot returned HTTP ${res.status}`);
}

export const testnet: Testnet = {
  async createWallet() {
    const wallet = { agent: Keypair.random(), friend: Keypair.random() };
    await Promise.all([fund(wallet.agent.publicKey()), fund(wallet.friend.publicKey())]);
    return wallet;
  },

  async pay(wallet, steps) {
    const horizon = new Horizon.Server(HORIZON_URL);
    const builder = new TransactionBuilder(await horizon.loadAccount(wallet.agent.publicKey()), {
      fee: BASE_FEE,
      networkPassphrase: Networks.TESTNET,
    });
    for (const { destination, amount } of steps) {
      builder.addOperation(
        Operation.payment({
          destination: destination === FRIEND ? wallet.friend.publicKey() : destination,
          asset: Asset.native(),
          amount,
        })
      );
    }
    const tx = builder.setTimeout(TX_TIMEOUT_SECONDS).build();
    tx.sign(wallet.agent);
    return (await horizon.submitTransaction(tx)).hash;
  },
};
