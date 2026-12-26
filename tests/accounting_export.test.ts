import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { migrateSqlite } from '../backend/db/migrate';
import {
  _setDb,
  appendAuditEntry,
  formatSpendingCsv,
  getSpendingExportRows,
} from '../backend/persistence';

describe('Accounting CSV export (#1148)', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    migrateSqlite(db);
    _setDb(db);

    appendAuditEntry({
      ts: '2026-01-10T12:00:00.000Z',
      taskType: 'stellar_payment',
      txHash: '1'.repeat(64),
      destination: 'GDEST1',
      asset: 'USDC:GISSUER',
      amount: '15.00',
      detail: JSON.stringify({
        category: 'data APIs',
        memo: 'Invoice #1, Q1',
        fiatValue: '15.00',
        approvalId: 'appr-1',
      }),
    });

    appendAuditEntry({
      ts: '2026-02-05T09:30:00.000Z',
      taskType: 'stellar_payment',
      txHash: '2'.repeat(64),
      destination: 'GDEST2',
      asset: 'XLM',
      amount: '100',
      detail: JSON.stringify({
        category: 'contractors',
        memo: 'Design "sprint"',
      }),
    });
  });

  afterEach(() => {
    _setDb(null);
    db.close();
  });

  it('filters by date range and formats RFC 4180 CSV cleanly', () => {
    const janRows = getSpendingExportRows({ from: '2026-01-01', to: '2026-01-31' }, db);
    expect(janRows).toHaveLength(1);
    expect(janRows[0]?.category).toBe('data APIs');
    expect(janRows[0]?.approvalId).toBe('appr-1');

    const allRows = getSpendingExportRows({}, db);
    expect(allRows).toHaveLength(2);

    const csv = formatSpendingCsv(allRows);
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe(
      'date,asset,amount,fiat_value,destination,memo,task_type,category,tx_hash,approval_id'
    );
    expect(lines[1]).toContain('"Invoice #1, Q1"');
    expect(lines[2]).toContain('"Design ""sprint"""');
  });
});
