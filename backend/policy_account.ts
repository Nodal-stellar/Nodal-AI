import { Contract, rpc, scValToNative, TransactionBuilder } from '@stellar/stellar-sdk';
import { config } from './config';
import { loadAccount, resolveNetworkPassphrase, simulateSorobanTx } from './rpc_client';
import { stroopsToString, toStroops } from './utils/amount';
import { spendingTracker, type SpendingTracker } from './spending_tracker';
import {
  isAgentPaused,
  pauseSubAgent,
  resumeSubAgent,
} from './kill_switch';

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
  if (!result.result) throw new Error('Policy query failed: simulation returned no result');
  return nativePolicy(scValToNative(result.result.retval));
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
}

// ─── Multi-agent treasury (#1154) ────────────────────────────────────────────

/** Spending envelope assigned to one agent sharing a single treasury account. */
export interface AgentEnvelope {
  agentId: string;
  name?: string;
  /** Per-asset limits (e.g. `{ XLM: '20' }`), or `{ '*': '50' }` for a combined cap. */
  limits: Record<string, string>;
  /** Rolling window in ms; defaults to `config.SPENDING_WINDOW_MS`. */
  windowMs?: number;
}

export interface AgentTreasuryStatus {
  agentId: string;
  name: string;
  paused: boolean;
  limits: Record<string, string>;
  spent: Record<string, string>;
  windowMs: number;
}

export interface TreasuryDashboard {
  treasuryAccount: string;
  agents: AgentTreasuryStatus[];
}

/**
 * Coordinates multiple agents spending from one funded treasury (policy account
 * or shared Stellar account), each with its own envelope limits, attribution,
 * dashboard snapshot, and independent kill switch (#1154).
 */
export class MultiAgentTreasury {
  readonly treasuryAccount: string;
  readonly tracker: SpendingTracker;
  private readonly envelopes = new Map<string, AgentEnvelope>();

  constructor(
    treasuryAccount: string = config.AGENT_POLICY_ACCOUNT ?? config.AGENT_PUBLIC_KEY,
    tracker: SpendingTracker = spendingTracker
  ) {
    this.treasuryAccount = treasuryAccount;
    this.tracker = tracker;
  }

  registerAgent(envelope: AgentEnvelope): void {
    const windowMs = envelope.windowMs ?? config.SPENDING_WINDOW_MS;
    const normalized: AgentEnvelope = { ...envelope, windowMs };
    this.envelopes.set(envelope.agentId, normalized);
    this.tracker.setAgentLimits(envelope.agentId, envelope.limits, windowMs);
  }

  unregisterAgent(agentId: string): void {
    this.envelopes.delete(agentId);
    this.tracker.removeAgentLimits(agentId);
  }

  getAgent(agentId: string): AgentEnvelope | undefined {
    return this.envelopes.get(agentId);
  }

  listAgents(): AgentEnvelope[] {
    return [...this.envelopes.values()];
  }

  pauseAgent(agentId: string, reason?: string, actor = 'admin'): void {
    pauseSubAgent(agentId, reason, actor);
  }

  resumeAgent(agentId: string, reason?: string, actor = 'admin'): void {
    resumeSubAgent(agentId, reason, actor);
  }

  isAgentPaused(agentId: string): boolean {
    return isAgentPaused(agentId);
  }

  getAgentStatus(agentId: string): AgentTreasuryStatus | undefined {
    const env = this.envelopes.get(agentId);
    if (!env) return undefined;
    const windowMs = env.windowMs ?? config.SPENDING_WINDOW_MS;
    const totals = this.tracker.agentTotals(agentId, windowMs);
    const spent: Record<string, string> = {};
    for (const [asset, stroops] of totals) {
      spent[asset] = stroopsToString(stroops);
    }
    return {
      agentId: env.agentId,
      name: env.name ?? env.agentId,
      paused: isAgentPaused(env.agentId),
      limits: { ...env.limits },
      spent,
      windowMs,
    };
  }

  getDashboard(): TreasuryDashboard {
    return {
      treasuryAccount: this.treasuryAccount,
      agents: [...this.envelopes.keys()]
        .map((id) => this.getAgentStatus(id))
        .filter((s): s is AgentTreasuryStatus => s !== undefined),
    };
  }
}

let _treasury: MultiAgentTreasury | null = null;

/** Process-wide treasury instance exposed by the HTTP server when configured. */
export function getTreasury(): MultiAgentTreasury | null {
  return _treasury;
}

export function setTreasury(treasury: MultiAgentTreasury | null): void {
  _treasury = treasury;
}
