/**
 * backend/billing/store.ts
 *
 * Issue #1151: SQLite-backed store for prepaid payer credit balances,
 * top-ups, and metered usage records.
 *
 * Uses exact BigInt stroops arithmetic and SQLite transactions so concurrent
 * metered calls never race or overdraw a payer's prepaid credit balance.
 */

import { randomUUID } from 'crypto';
import type Database from 'better-sqlite3';
import { config } from '../config';
import { getDb } from '../db/sqlite';
import { fromStroops, toStroops } from '../utils/amount';
import type {
  CreditTopUpRecord,
  DebitUsageResult,
  PayerCreditAccount,
  UsageRecord,
} from './types';

function ensureBillingSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS billing_accounts (
      payer TEXT NOT NULL,
      assetCode TEXT NOT NULL,
      assetIssuer TEXT,
      balanceStroops TEXT NOT NULL DEFAULT '0',
      totalDepositedStroops TEXT NOT NULL DEFAULT '0',
      totalSpentStroops TEXT NOT NULL DEFAULT '0',
      updatedAt TEXT NOT NULL,
      PRIMARY KEY (payer, assetCode)
    );

    CREATE TABLE IF NOT EXISTS billing_topups (
      id TEXT PRIMARY KEY,
      payer TEXT NOT NULL,
      assetCode TEXT NOT NULL,
      assetIssuer TEXT,
      amountStroops TEXT NOT NULL,
      txHash TEXT,
      createdAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_billing_topups_payer_ts
      ON billing_topups (payer, assetCode, createdAt);

    CREATE TABLE IF NOT EXISTS billing_usage (
      id TEXT PRIMARY KEY,
      payer TEXT NOT NULL,
      route TEXT NOT NULL,
      method TEXT NOT NULL,
      planId TEXT NOT NULL,
      units INTEGER NOT NULL,
      unitPriceStroops TEXT NOT NULL,
      costStroops TEXT NOT NULL,
      assetCode TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      metadata TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_billing_usage_payer_ts
      ON billing_usage (payer, assetCode, timestamp);
  `);
}

export interface DebitUsageInput {
  payer: string;
  route: string;
  method: string;
  planId: string;
  pricePerCall: string;
  units?: number;
  assetCode?: string;
  lowBalanceThreshold?: string;
  metadata?: Record<string, unknown>;
  timestamp?: string;
}

export class BillingStore {
  private readonly getDatabase: () => Database.Database;

  constructor(dbProvider: () => Database.Database = getDb) {
    this.getDatabase = dbProvider;
  }

  private db(): Database.Database {
    const db = this.getDatabase();
    ensureBillingSchema(db);
    return db;
  }

  /**
   * Credit a payer's prepaid balance (e.g. after an on-chain top-up settles).
   */
  topUp(params: {
    payer: string;
    amount: string;
    assetCode?: string;
    assetIssuer?: string;
    txHash?: string;
    createdAt?: string;
  }): { account: PayerCreditAccount; topUp: CreditTopUpRecord } {
    const assetCode = params.assetCode ?? config.X402_ASSET_CODE;
    const amountStroops = toStroops(params.amount);
    if (amountStroops <= 0n) {
      throw new Error('Top-up amount must be greater than zero');
    }

    const now = params.createdAt ?? new Date().toISOString();
    const topUpId = `topup_${randomUUID()}`;
    const db = this.db();

    const runTx = db.transaction(() => {
      const existing = db
        .prepare(
          `SELECT balanceStroops, totalDepositedStroops, totalSpentStroops, assetIssuer
           FROM billing_accounts WHERE payer = ? AND assetCode = ?`
        )
        .get(params.payer, assetCode) as
        | {
            balanceStroops: string;
            totalDepositedStroops: string;
            totalSpentStroops: string;
            assetIssuer: string | null;
          }
        | undefined;

      const prevBalance = existing ? BigInt(existing.balanceStroops) : 0n;
      const prevDeposited = existing ? BigInt(existing.totalDepositedStroops) : 0n;
      const prevSpent = existing ? BigInt(existing.totalSpentStroops) : 0n;
      const nextBalance = prevBalance + amountStroops;
      const nextDeposited = prevDeposited + amountStroops;
      const issuer = params.assetIssuer ?? existing?.assetIssuer ?? null;

      db.prepare(
        `INSERT INTO billing_accounts
          (payer, assetCode, assetIssuer, balanceStroops, totalDepositedStroops, totalSpentStroops, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(payer, assetCode) DO UPDATE SET
           assetIssuer = COALESCE(excluded.assetIssuer, billing_accounts.assetIssuer),
           balanceStroops = excluded.balanceStroops,
           totalDepositedStroops = excluded.totalDepositedStroops,
           updatedAt = excluded.updatedAt`
      ).run(
        params.payer,
        assetCode,
        issuer,
        nextBalance.toString(),
        nextDeposited.toString(),
        prevSpent.toString(),
        now
      );

      db.prepare(
        `INSERT INTO billing_topups (id, payer, assetCode, assetIssuer, amountStroops, txHash, createdAt)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        topUpId,
        params.payer,
        assetCode,
        issuer,
        amountStroops.toString(),
        params.txHash ?? null,
        now
      );

      const account: PayerCreditAccount = {
        payer: params.payer,
        assetCode,
        ...(issuer ? { assetIssuer: issuer } : {}),
        balanceStroops: nextBalance.toString(),
        balance: fromStroops(nextBalance),
        totalDepositedStroops: nextDeposited.toString(),
        totalDeposited: fromStroops(nextDeposited),
        totalSpentStroops: prevSpent.toString(),
        totalSpent: fromStroops(prevSpent),
        updatedAt: now,
      };

      const topUp: CreditTopUpRecord = {
        id: topUpId,
        payer: params.payer,
        assetCode,
        ...(issuer ? { assetIssuer: issuer } : {}),
        amountStroops: amountStroops.toString(),
        amount: fromStroops(amountStroops),
        ...(params.txHash ? { txHash: params.txHash } : {}),
        createdAt: now,
      };

      return { account, topUp };
    });

    return runTx();
  }

  /**
   * Read a payer's current prepaid credit account (returns zeroed account if not yet funded).
   */
  getAccount(payer: string, assetCode: string = config.X402_ASSET_CODE): PayerCreditAccount {
    const db = this.db();
    const row = db
      .prepare(
        `SELECT payer, assetCode, assetIssuer, balanceStroops, totalDepositedStroops, totalSpentStroops, updatedAt
         FROM billing_accounts WHERE payer = ? AND assetCode = ?`
      )
      .get(payer, assetCode) as
      | {
          payer: string;
          assetCode: string;
          assetIssuer: string | null;
          balanceStroops: string;
          totalDepositedStroops: string;
          totalSpentStroops: string;
          updatedAt: string;
        }
      | undefined;

    if (!row) {
      return {
        payer,
        assetCode,
        balanceStroops: '0',
        balance: '0.0000000',
        totalDepositedStroops: '0',
        totalDeposited: '0.0000000',
        totalSpentStroops: '0',
        totalSpent: '0.0000000',
        updatedAt: new Date(0).toISOString(),
      };
    }

    return {
      payer: row.payer,
      assetCode: row.assetCode,
      ...(row.assetIssuer ? { assetIssuer: row.assetIssuer } : {}),
      balanceStroops: row.balanceStroops,
      balance: fromStroops(BigInt(row.balanceStroops)),
      totalDepositedStroops: row.totalDepositedStroops,
      totalDeposited: fromStroops(BigInt(row.totalDepositedStroops)),
      totalSpentStroops: row.totalSpentStroops,
      totalSpent: fromStroops(BigInt(row.totalSpentStroops)),
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Atomically debit metered usage from a payer's prepaid credit balance.
   * Rejects without mutating balance when insufficient credit is available.
   */
  debitUsage(input: DebitUsageInput): DebitUsageResult {
    const assetCode = input.assetCode ?? config.X402_ASSET_CODE;
    const units = input.units ?? 1;
    if (!Number.isInteger(units) || units <= 0) {
      throw new Error('units must be a positive integer');
    }

    const unitPriceStroops = toStroops(input.pricePerCall);
    const costStroops = unitPriceStroops * BigInt(units);
    const thresholdStroops =
      input.lowBalanceThreshold !== undefined ? toStroops(input.lowBalanceThreshold) : 0n;
    const now = input.timestamp ?? new Date().toISOString();
    const db = this.db();

    const runTx = db.transaction((): DebitUsageResult => {
      const row = db
        .prepare(
          `SELECT balanceStroops, totalSpentStroops
           FROM billing_accounts WHERE payer = ? AND assetCode = ?`
        )
        .get(input.payer, assetCode) as
        | { balanceStroops: string; totalSpentStroops: string }
        | undefined;

      const currentBalance = row ? BigInt(row.balanceStroops) : 0n;
      const currentSpent = row ? BigInt(row.totalSpentStroops) : 0n;

      if (currentBalance < costStroops) {
        return {
          ok: false,
          reason: 'insufficient_balance',
          currentBalanceStroops: currentBalance.toString(),
          currentBalance: fromStroops(currentBalance),
          requiredStroops: costStroops.toString(),
          required: fromStroops(costStroops),
        };
      }

      const remaining = currentBalance - costStroops;
      const nextSpent = currentSpent + costStroops;

      db.prepare(
        `UPDATE billing_accounts
         SET balanceStroops = ?, totalSpentStroops = ?, updatedAt = ?
         WHERE payer = ? AND assetCode = ?`
      ).run(remaining.toString(), nextSpent.toString(), now, input.payer, assetCode);

      const usageId = `usage_${randomUUID()}`;
      db.prepare(
        `INSERT INTO billing_usage
          (id, payer, route, method, planId, units, unitPriceStroops, costStroops, assetCode, timestamp, metadata)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        usageId,
        input.payer,
        input.route,
        input.method.toUpperCase(),
        input.planId,
        units,
        unitPriceStroops.toString(),
        costStroops.toString(),
        assetCode,
        now,
        input.metadata ? JSON.stringify(input.metadata) : null
      );

      const usageRecord: UsageRecord = {
        id: usageId,
        payer: input.payer,
        route: input.route,
        method: input.method.toUpperCase(),
        planId: input.planId,
        units,
        unitPriceStroops: unitPriceStroops.toString(),
        costStroops: costStroops.toString(),
        cost: fromStroops(costStroops),
        assetCode,
        timestamp: now,
        ...(input.metadata ? { metadata: input.metadata } : {}),
      };

      return {
        ok: true,
        remainingBalanceStroops: remaining.toString(),
        remainingBalance: fromStroops(remaining),
        usageRecord,
        lowBalanceWarning: remaining <= thresholdStroops,
      };
    });

    return runTx();
  }

  /** List usage records for a payer within an optional ISO timestamp range `[from, to)`. */
  listUsageRecords(
    payer: string,
    options: { assetCode?: string; from?: string; to?: string } = {}
  ): UsageRecord[] {
    const assetCode = options.assetCode ?? config.X402_ASSET_CODE;
    const db = this.db();
    const conditions = ['payer = ?', 'assetCode = ?'];
    const params: unknown[] = [payer, assetCode];

    if (options.from) {
      conditions.push('timestamp >= ?');
      params.push(options.from);
    }
    if (options.to) {
      conditions.push('timestamp < ?');
      params.push(options.to);
    }

    const rows = db
      .prepare(
        `SELECT id, payer, route, method, planId, units, unitPriceStroops, costStroops, assetCode, timestamp, metadata
         FROM billing_usage
         WHERE ${conditions.join(' AND ')}
         ORDER BY timestamp ASC`
      )
      .all(...params) as Array<{
      id: string;
      payer: string;
      route: string;
      method: string;
      planId: string;
      units: number;
      unitPriceStroops: string;
      costStroops: string;
      assetCode: string;
      timestamp: string;
      metadata: string | null;
    }>;

    return rows.map((r) => ({
      id: r.id,
      payer: r.payer,
      route: r.route,
      method: r.method,
      planId: r.planId,
      units: r.units,
      unitPriceStroops: r.unitPriceStroops,
      costStroops: r.costStroops,
      cost: fromStroops(BigInt(r.costStroops)),
      assetCode: r.assetCode,
      timestamp: r.timestamp,
      ...(r.metadata ? { metadata: JSON.parse(r.metadata) as Record<string, unknown> } : {}),
    }));
  }

  /** List top-up records for a payer within an optional ISO timestamp range `[from, to)`. */
  listTopUps(
    payer: string,
    options: { assetCode?: string; from?: string; to?: string } = {}
  ): CreditTopUpRecord[] {
    const assetCode = options.assetCode ?? config.X402_ASSET_CODE;
    const db = this.db();
    const conditions = ['payer = ?', 'assetCode = ?'];
    const params: unknown[] = [payer, assetCode];

    if (options.from) {
      conditions.push('createdAt >= ?');
      params.push(options.from);
    }
    if (options.to) {
      conditions.push('createdAt < ?');
      params.push(options.to);
    }

    const rows = db
      .prepare(
        `SELECT id, payer, assetCode, assetIssuer, amountStroops, txHash, createdAt
         FROM billing_topups
         WHERE ${conditions.join(' AND ')}
         ORDER BY createdAt ASC`
      )
      .all(...params) as Array<{
      id: string;
      payer: string;
      assetCode: string;
      assetIssuer: string | null;
      amountStroops: string;
      txHash: string | null;
      createdAt: string;
    }>;

    return rows.map((r) => ({
      id: r.id,
      payer: r.payer,
      assetCode: r.assetCode,
      ...(r.assetIssuer ? { assetIssuer: r.assetIssuer } : {}),
      amountStroops: r.amountStroops,
      amount: fromStroops(BigInt(r.amountStroops)),
      ...(r.txHash ? { txHash: r.txHash } : {}),
      createdAt: r.createdAt,
    }));
  }

  /** Sum top-ups strictly before `beforeIso` (used to compute opening balance). */
  sumTopUpsBefore(payer: string, beforeIso: string, assetCode: string = config.X402_ASSET_CODE): bigint {
    const rows = this.listTopUps(payer, { assetCode, to: beforeIso });
    return rows.reduce((acc, r) => acc + BigInt(r.amountStroops), 0n);
  }

  /** Sum usage costs strictly before `beforeIso` (used to compute opening balance). */
  sumUsageBefore(payer: string, beforeIso: string, assetCode: string = config.X402_ASSET_CODE): bigint {
    const rows = this.listUsageRecords(payer, { assetCode, to: beforeIso });
    return rows.reduce((acc, r) => acc + BigInt(r.costStroops), 0n);
  }
}
