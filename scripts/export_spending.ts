/**
 * scripts/export_spending.ts
 *
 * Export categorised agent spending as QuickBooks/Xero-friendly CSV (#1148).
 *
 * Usage:
 *   npm run export:spending -- --from 2026-01-01 --to 2026-01-31
 *   npm run export:spending -- --category "data APIs" --out spending.csv
 */

import * as fs from 'fs';
import Database from 'better-sqlite3';
import * as dotenv from 'dotenv';
import { formatSpendingCsv, getSpendingExportRows } from '../backend/persistence';

dotenv.config();

function readFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  return idx !== -1 ? args[idx + 1] : undefined;
}

const args = process.argv.slice(2);
const dbPath = readFlag(args, '--db') ?? process.env.DB_PATH ?? './agent.db';
const from = readFlag(args, '--from');
const to = readFlag(args, '--to');
const category = readFlag(args, '--category');
const agentId = readFlag(args, '--agent');
const outPath = readFlag(args, '--out');

const db = new Database(dbPath, { readonly: true, fileMustExist: true });
try {
  const rows = getSpendingExportRows({ from, to, category, agentId }, db);
  const csv = formatSpendingCsv(rows);
  if (outPath) {
    fs.writeFileSync(outPath, csv, 'utf8');
    process.stderr.write(`Wrote ${rows.length} row(s) to ${outPath}\n`);
  } else {
    process.stdout.write(csv);
  }
} finally {
  db.close();
}
