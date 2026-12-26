/**
 * backend/triggers.ts
 *
 * Event-driven triggers for autonomous PayFi.
 * "when X arrives from Y, do Z" - persisted and deduplicated.
 */

import { PayFiAgent, AgentTask, TaskType, VALUE_MOVING_TASK_TYPES } from './agent';
import { ErrorType } from './errors';
import { config } from './config';
import { createLogger } from './utils/logger';
import { getStorage } from './db/storage';
import { pruneTriggerEvents as pruneTriggerEventRows } from './db/sqlite';
import { recordAuditDecision } from './persistence';
import { tryToStroops } from './utils/amount';
import { listen as listenContractEvents } from './tools/ContractEventListener';
import { watchContractStorage, ContractStorageWatcherOptions } from './tools/ContractStorageWatcherTool';
import { xdr } from '@stellar/stellar-sdk';
import { alertTriggerFailed } from './alerts';
import { triggerFiresTotal } from './metrics';
import { matchIncomingPaymentRequests } from './tools/PaymentRequestTool';

// Re-export for testing
export { listenContractEvents, watchContractStorage };

const log = createLogger('triggers');

/**
 * Valid task types that can be used in triggers.
 */
const VALID_TRIGGER_TASK_TYPES: ReadonlySet<TaskType> = new Set<TaskType>([
  'stellar_payment',
  'soroban_invoke',
  'x402_respond',
  'change_trust',
  'multisig_payment',
  'batch_payment',
  'path_payment',
  'fee_bump',
  'dex_offer',
  'liquidity_pool',
  'data_entry',
  'sequence_number',
  'sponsored_account',
  'soroban_deploy',
  'swap',
  'set_options',
  'account_info',
  'balance_check',
  'stellar_toml',
  'soroban_query',
  'soroban_event_query',
  'stellar_identity_auth',
  'friendbot',
  'nano_payment',
  'ledger_info',
  'network_status',
  'offer_book',
  'soroban_storage',
  'payment_request',
]);

/**
 * Check if a task type is value-moving (changes ledger state).
 */
function isValueMovingTask(taskType: TaskType): boolean {
  return VALUE_MOVING_TASK_TYPES.has(taskType);
}

export type TriggerSource = 'payment' | 'contract_event' | 'storage_change';

export interface TriggerFilter {
  /** Filter by source asset code (e.g., 'USDC') */
  assetCode?: string;
  /** Filter by asset issuer (required for non-XLM assets) */
  assetIssuer?: string;
  /** Filter by sender public key */
  from?: string;
  /** Filter by amount threshold */
  minAmount?: string;
  /** Filter by contract ID */
  contractId?: string;
  /** Filter by event topics */
  eventTopics?: string[];
  /** Filter by storage key */
  storageKey?: string;
}

export interface Trigger {
  id: string;
  source: TriggerSource;
  filter: TriggerFilter;
  /** Task to execute when trigger fires */
  task: AgentTask;
  enabled: boolean;
  createdAt: string;
  lastFiredAt?: string;
}

/**
 * Persist trigger to database.
 */
async function saveTrigger(trigger: Trigger): Promise<void> {
  await getStorage().saveTrigger(trigger);
}

/**
 * Load all triggers from database.
 */
async function loadTriggers(): Promise<Trigger[]> {
  return getStorage().loadTriggers();
}

/**
 * Generate a unique event ID from a Horizon payment event.
 * Uses tx hash + op index which is immutable and controlled by the network,
 * not the sender. This prevents replay attacks with different nonces.
 */
function generatePaymentEventId(payment: any): string {
  const txHash = payment.transaction_hash;
  const opIndex = payment.application_order ?? payment.order;
  return `payment:${txHash}:${opIndex}`;
}

/**
 * Record in the audit log that `trigger` fired for `eventId` and is about to
 * run its task (#1022).
 */
function auditTriggerFired(triggerId: string, trigger: Trigger, eventId: string): void {
  recordAuditDecision('trigger_fired', `trigger:${triggerId}`, {
    taskType: trigger.task.type,
    ...(trigger.task.correlationId ? { correlationId: trigger.task.correlationId } : {}),
    detail: JSON.stringify({ triggerId, source: trigger.source, eventId }),
  });
}

/**
 * Record that a trigger fired for an event (dedupe).
 * Returns true if this is a new event (trigger should fire), false if already fired.
 * Prunes old records when the threshold is reached to prevent unbounded growth.
 */
async function recordTriggerFired(triggerId: string, eventId: string): Promise<boolean> {
  return getStorage().recordTriggerFired(triggerId, eventId);
}

/**
 * Drop trigger_events dedupe rows fired before `beforeIso` (#963). These
 * exist only to make `recordTriggerFired` idempotent for a bounded replay
 * window, so old rows carry no lasting value.
 */
export function pruneTriggerEvents(beforeIso: string): number {
  try {
    return pruneTriggerEventRows(beforeIso);
  } catch {
    // Table doesn't exist yet
    return 0;
  }
}

/**
 * Check if event matches trigger filter.
 */
export function matchesFilter(event: unknown, filter: TriggerFilter): boolean {
  const e = event as Record<string, unknown>;

  if (filter.assetCode) {
    const eventAssetCode = (e.assetCode as string) ?? (e.asset as string);
    // For non-XLM assets, require assetIssuer match too
    if (filter.assetCode !== 'XLM' && filter.assetIssuer) {
      const eventAssetIssuer = (e.assetIssuer as string) ?? '';
      if (eventAssetCode !== filter.assetCode || eventAssetIssuer !== filter.assetIssuer) {
        return false;
      }
    } else {
      // For XLM or when no issuer specified, match only on code
      if (eventAssetCode !== filter.assetCode) return false;
    }
  }

  if (filter.from) {
    if (e.from !== filter.from && e.source !== filter.from) return false;
  }

  if (filter.minAmount) {
    const eventStroops = tryToStroops(String(e.amount ?? e.value ?? '0'));
    const minStroops = tryToStroops(filter.minAmount);
    if (eventStroops !== null && minStroops !== null) {
      if (eventStroops < minStroops) return false;
    } else {
      return false;
    }
  }

  if (filter.contractId) {
    if (e.contractId !== filter.contractId) return false;
  }

  if (filter.eventTopics?.length) {
    const eventTopics = (e.topics as string[]) ?? [];
    if (!filter.eventTopics.some((t) => eventTopics.includes(t))) return false;
  }

  return true;
}

/**
 * TriggerManager - handles event-driven automation.
 */
export class TriggerManager {
  private triggers: Map<string, Trigger> = new Map();
  private agent: PayFiAgent;
  private unlistenContract?: () => void;
  private unlistenStorage?: () => void;
  private contractWatchers = new Map<string, { stop: () => void; triggers: Set<string> }>();
  private storageWatchers = new Map<string, { stop: () => void; triggers: Set<string> }>();

  constructor(agent: PayFiAgent) {
    this.agent = agent;
  }

  /**
   * Load triggers from database and start listening.
   */
  async start(): Promise<void> {
    const loaded = await loadTriggers();
    for (const trigger of loaded) {
      this.triggers.set(trigger.id, trigger);
    }
    log.info({ count: this.triggers.size }, 'Triggers loaded');

    // Set up listeners
    this.setupPaymentListener();
    this.setupContractListener();
    this.setupStorageListener();
  }

  private setupPaymentListener(): void {
    this.agent.startListening('trigger', async (challenge, rawPayment) => {
      const payment = {
        assetCode: challenge.assetCode,
        assetIssuer: challenge.assetIssuer,
        from: challenge.payTo, // Incoming payment
        amount: challenge.amount,
      };

      // Automatically mark any matching SEP-7 payment requests as paid (#1150)
      try {
        const raw = rawPayment as Record<string, unknown> | undefined;
        matchIncomingPaymentRequests({
          destination: (raw?.to as string) ?? config.AGENT_PUBLIC_KEY,
          from: (raw?.from as string) ?? payment.from,
          amount: payment.amount,
          assetCode: payment.assetCode,
          assetIssuer: payment.assetIssuer,
          memo: typeof raw?.memo === 'string' ? raw.memo : undefined,
          txHash: typeof raw?.transaction_hash === 'string' ? raw.transaction_hash : undefined,
        });
      } catch (err) {
        log.warn({ error: err instanceof Error ? err.message : String(err) }, 'Failed to reconcile SEP-7 payment requests');
      }

      // Generate event ID from on-chain payment data (tx hash + op index)
      const eventId = generatePaymentEventId(rawPayment);

      for (const [id, trigger] of this.triggers) {
        if (!trigger.enabled || trigger.source !== 'payment') continue;
        if (!matchesFilter(payment, trigger.filter)) continue;

        // Dedupe by on-chain event ID (immutable, network-controlled)
        const isNew = await recordTriggerFired(id, eventId);
        if (!isNew) continue;

        // Spending limits and approvals are enforced by agent.run().
        auditTriggerFired(id, trigger, eventId);
        log.info({ triggerId: id, eventId }, 'Trigger firing');
        await this.runTrigger(trigger);

        // Update last fired
        trigger.lastFiredAt = new Date().toISOString();
        await saveTrigger(trigger);
      }
    });
  }

  private setupContractListener(): void {
    // Group triggers by contractId
    const contractTriggers = new Map<string, Trigger[]>();

    for (const [id, trigger] of this.triggers) {
      if (!trigger.enabled || trigger.source !== 'contract_event') continue;
      if (!trigger.filter.contractId) continue;
      const triggers = contractTriggers.get(trigger.filter.contractId) ?? [];
      triggers.push(trigger);
      contractTriggers.set(trigger.filter.contractId, triggers);
    }

    // Set up a listener for each contractId with contract_event triggers
    for (const [contractId, triggers] of contractTriggers) {
      const eventTypes = triggers
        .map((t) => t.filter.eventTopics ?? [])
        .flat()
        .filter((v, i, a) => a.indexOf(v) === i); // dedupe

      const handle = listenContractEvents(
        contractId,
        eventTypes,
        (event) => {
          this.handleContractEvent(contractId, event, triggers);
        },
        { maxReconnectAttempts: 5 }
      );

      this.contractWatchers.set(contractId, {
        stop: () => {
          handle.stop();
          handle.removeAllListeners();
        },
        triggers: new Set(triggers.map((t) => t.id)),
      });
    }

    this.unlistenContract = () => {
      for (const { stop } of this.contractWatchers.values()) {
        stop();
      }
      this.contractWatchers.clear();
    };
  }

  private setupStorageListener(): void {
    // Group triggers by contractId
    const contractOptions = new Map<string, ContractStorageWatcherOptions>();

    for (const [id, trigger] of this.triggers) {
      if (!trigger.enabled || trigger.source !== 'storage_change') continue;
      if (!trigger.filter.contractId) continue;
      if (!trigger.filter.storageKey) continue;

      const contractId = trigger.filter.contractId;
      const options = contractOptions.get(contractId);

      if (options) {
        options.keys.push(trigger.filter.storageKey);
      } else {
        // Parse storageKey string to xdr.LedgerKey
        let keys: (xdr.LedgerKey | xdr.ScVal | string)[] = [];
        try {
          keys.push(xdr.LedgerKey.fromXDR(trigger.filter.storageKey, 'base64'));
        } catch {
          try {
            const scVal = xdr.ScVal.fromXDR(trigger.filter.storageKey, 'base64');
            keys.push(scVal);
          } catch {
            keys.push(trigger.filter.storageKey);
          }
        }

        contractOptions.set(contractId, {
          contractId,
          keys,
          pollIntervalMs: config.CONTRACT_EVENT_POLL_MS || 5000,
        });
      }
    }

    // Set up a watcher for each contractId with storage_change triggers
    for (const [contractId, options] of contractOptions) {
      const handle = watchContractStorage(options);

      handle.on('change', (event) => {
        this.handleStorageChange(contractId, event);
      });

      this.storageWatchers.set(contractId, {
        stop: () => {
          handle.stop();
          handle.removeAllListeners();
        },
        triggers: new Set(
          Array.from(this.triggers.values())
            .filter((t) => t.enabled && t.source === 'storage_change' && t.filter.contractId === contractId)
            .map((t) => t.id)
        ),
      });
    }

    this.unlistenStorage = () => {
      for (const { stop } of this.storageWatchers.values()) {
        stop();
      }
      this.storageWatchers.clear();
    };
  }

  /**
   * Run a fired trigger's task, raising a `trigger_failed` alert when it fails.
   * A task held for approval is not a failure; the approval has its own alert.
   */
  private async runTrigger(trigger: Trigger): Promise<void> {
    const alert = (error: string) =>
      alertTriggerFailed({
        triggerId: trigger.id,
        source: trigger.source,
        taskType: trigger.task.type,
        error,
      });
    const source = trigger.source;
    try {
      const result = await this.agent.run(trigger.task);
      const held = result.errorType === ErrorType.PendingApproval;
      triggerFiresTotal.inc({
        source,
        result: result.success ? 'success' : held ? 'pending_approval' : 'failure',
      });
      if (!result.success && !held) alert(result.error ?? 'unknown error');
    } catch (err) {
      triggerFiresTotal.inc({ source, result: 'failure' });
      alert(err instanceof Error ? err.message : String(err));
      throw err;
    }
  }

  /**
   * Create a new trigger.
   * 
   * @throws Error if task type is not valid or value-moving task is not enabled
   */
  async createTrigger(options: {
    source: TriggerSource;
    filter: TriggerFilter;
    task: AgentTask;
  }): Promise<Trigger> {
    const { source, filter, task } = options;

    // Anyone can issue an asset with the same code, so a non-native filter that
    // omits the issuer would fire on a worthless look-alike token.
    if (filter.assetCode && filter.assetCode !== 'XLM' && !filter.assetIssuer) {
      throw new Error(
        `assetIssuer is required for non-XLM asset trigger (assetCode: ${filter.assetCode})`
      );
    }

    // Validate task type is supported
    if (!VALID_TRIGGER_TASK_TYPES.has(task.type)) {
      throw new Error(
        `Invalid task type "${task.type}" for trigger. Must be one of: ${Array.from(VALID_TRIGGER_TASK_TYPES).join(', ')}`,
      );
    }

    // Value-moving tasks require explicit permission
    if (isValueMovingTask(task.type)) {
      if (config.TRIGGER_ALLOW_PAYMENTS !== true) {
        throw new Error(
          'Value-moving triggers are disabled. Set TRIGGER_ALLOW_PAYMENTS=true to enable.',
        );
      }

      log.warn(
        { triggerSource: source, taskType: task.type },
        'Value-moving trigger created — payments enabled',
      );
    }

    const trigger: Trigger = {
      id: `trig_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`,
      source,
      filter,
      task,
      enabled: true,
      createdAt: new Date().toISOString(),
    };

    this.triggers.set(trigger.id, trigger);
    await saveTrigger(trigger);

    log.info({ triggerId: trigger.id, source: trigger.source, taskType: trigger.task.type }, 'Trigger created');
    return trigger;
  }

  /**
   * Enable/disable a trigger.
   */
  async setTriggerEnabled(id: string, enabled: boolean): Promise<void> {
    const trigger = this.triggers.get(id);
    if (!trigger) throw new Error(`Trigger not found: ${id}`);

    trigger.enabled = enabled;
    await saveTrigger(trigger);
    log.info({ triggerId: id, enabled }, 'Trigger updated');
  }

  /**
   * Delete a trigger.
   */
  async deleteTrigger(id: string): Promise<void> {
    this.triggers.delete(id);
    await getStorage().deleteTrigger(id);
    log.info({ triggerId: id }, 'Trigger deleted');
  }

  /**
   * Get all triggers.
   */
  getTriggers(): Trigger[] {
    return Array.from(this.triggers.values());
  }

  /**
   * Handle contract event and fire matching triggers.
   */
  private async handleContractEvent(contractId: string, event: any, triggers: Trigger[]): Promise<void> {
    const e = {
      contractId,
      topics: (event.topic ?? []).map((t: any) => t.toString()),
      value: event.value?.toXDR?.('base64') ?? event.value ?? null,
      ledger: event.ledger,
    };

    for (const trigger of triggers) {
      if (!trigger.enabled || trigger.filter.contractId !== contractId) continue;
      if (!matchesFilter(e, trigger.filter)) continue;

      // Dedupe by event ID (contract event ID)
      const eventId = event.id;
      const isNew = await recordTriggerFired(trigger.id, eventId);
      if (!isNew) continue;

      auditTriggerFired(trigger.id, trigger, eventId);
      log.info({ triggerId: trigger.id, eventId }, 'Contract event trigger firing');
      await this.runTrigger(trigger);

      // Update last fired
      trigger.lastFiredAt = new Date().toISOString();
      await saveTrigger(trigger);
    }
  }

  /**
   * Handle storage change and fire matching triggers.
   */
  private async handleStorageChange(contractId: string, change: any): Promise<void> {
    const e = {
      contractId,
      storageKey: change.keyXdr,
      oldValue: change.oldValue,
      newValue: change.newValue,
      ledger: change.ledger,
    };

    for (const [id, trigger] of this.triggers) {
      if (!trigger.enabled || trigger.source !== 'storage_change') continue;
      if (trigger.filter.contractId !== contractId) continue;
      if (trigger.filter.storageKey && trigger.filter.storageKey !== change.keyXdr) continue;

      // Dedupe by ledger + key
      const eventId = `${e.ledger ?? 'unknown'}:${change.keyXdr}`;
      const isNew = await recordTriggerFired(id, eventId);
      if (!isNew) continue;

      auditTriggerFired(id, trigger, eventId);
      log.info({ triggerId: id, eventId }, 'Storage change trigger firing');
      await this.runTrigger(trigger);

      // Update last fired
      trigger.lastFiredAt = new Date().toISOString();
      await saveTrigger(trigger);
    }
  }

  /**
   * Stop all listeners and cleanup.
   */
  stop(): void {
    this.agent.stopListening();
    this.agent.stopContractListener();
    this.agent.stopStorageWatcher();
    
    // Stop contract event watchers
    if (this.unlistenContract) {
      this.unlistenContract();
    }
    
    // Stop storage watchers
    if (this.unlistenStorage) {
      this.unlistenStorage();
    }
    
    this.triggers.clear();
    this.contractWatchers.clear();
    this.storageWatchers.clear();
    log.info('TriggerManager stopped');
  }
}


