import { Contract, rpc, scValToNative, TransactionBuilder } from '@stellar/stellar-sdk';
import { config } from './config';
import { loadAccount, resolveNetworkPassphrase, simulateSorobanTx } from './rpc_client';
import { stroopsToString, toStroops } from './utils/amount';
import { agentEnvelopes } from './treasury';

export interface OnChainPolicy {
  limit: string;
  window: number;
  spent: string;
  windowStart: number;
  owner: string;
  token: string;
}

function nativePolicy(value: unknown): OnChainPolicy {
  const p = value as Record<string, unknown>;
  const get = (key: string, fallback: unknown) => p[key] ?? p[key.replace(/_([a-z])/g, (_, c) => c.toUpperCase())] ?? fallback;
  return {
    owner: String(get('owner', '')),
    token: String(get('token', '')),
    limit: String(get('limit', '0')),
    window: Number(get('window', 0)),
    windowStart: Number(get('window_start', get('windowStart', 0))),
    spent: String(get('spent', '0')),
  };
}

export async function getOnChainPolicy(): Promise<OnChainPolicy | null> {
  if (!config.AGENT_POLICY_ACCOUNT) return null;
  const account = await loadAccount(config.AGENT_PUBLIC_KEY);
  const tx = new TransactionBuilder(account, {
    fee: '0',
    networkPassphrase: resolveNetworkPassphrase(config.STELLAR_NETWORK),
  })
    .addOperation(new Contract(config.AGENT_POLICY_ACCOUNT).call('get_policy'))
    .setTimeout(30)
    .build();
  const result = await simulateSorobanTx(tx);
  if (rpc.Api.isSimulationError(result)) throw new Error(`Policy query failed: ${result.error ?? 'simulation error'}`);
  return nativePolicy(scValToNative(result.result.retval));
}

/**
 * Multi-agent treasury (#1154): every agent envelope draws on the one policy
 * account, so their combined limits must fit inside its on-chain limit —
 * otherwise agents that each stay within their envelope could still be
 * refused on-chain.
 */
export function validateTreasuryEnvelopes(policy: OnChainPolicy): void {
  let total = 0n;
  for (const envelope of agentEnvelopes().values()) total += envelope.limitStroops;
  if (total > BigInt(policy.limit)) {
    throw new Error(
      `AGENT_ENVELOPES total ${stroopsToString(total)} exceeds on-chain policy limit ${policy.limit} stroops`
    );
  }
}

export async function validateOnChainPolicy(): Promise<void> {
  const policy = await getOnChainPolicy();
  if (!policy) return;
  const configured = toStroops(config.AGENT_SPENDING_LIMIT);
  if (BigInt(policy.limit) < configured) {
    throw new Error(
      `AGENT_SPENDING_LIMIT ${config.AGENT_SPENDING_LIMIT} exceeds on-chain policy limit ${policy.limit} stroops`
    );
  }
  validateTreasuryEnvelopes(policy);
}
