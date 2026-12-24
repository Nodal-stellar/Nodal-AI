#!/usr/bin/env node
/* eslint-disable no-restricted-properties */
/**
 * backend/mcp/server.ts - Add npx nodal-ai mcp command entry
 *
 * Compiled to dist/backend/mcp/index.js and exposed as the `nodal-mcp` bin.
 */

// Normalise MCP_TRANSPORT before any module import so logger.ts picks up the
// canonical value.  Treat missing / empty as 'stdio' (the default transport).
if (!process.env.MCP_TRANSPORT) {
  process.env.MCP_TRANSPORT = 'stdio';
}

import * as fs from 'fs';
import { PayFiAgent } from '../agent';
import { config } from '../config';
import { formatSpendingCsv, getSpendingExportRows } from '../persistence';
import { verifyReceipt, type SignedPaymentReceipt } from '../receipts';
import { startMCPServer, startMCPHTTPServer } from './server';

function readFlag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(name);
  return idx !== -1 ? args[idx + 1] : undefined;
}

function runCliSubcommand(argv: string[]): boolean {
  const cmd = argv[0];
  if (cmd === 'export') {
    const from = readFlag(argv, '--from');
    const to = readFlag(argv, '--to');
    const category = readFlag(argv, '--category');
    const agentId = readFlag(argv, '--agent');
    const outPath = readFlag(argv, '--out');
    const rows = getSpendingExportRows({ from, to, category, agentId });
    const csv = formatSpendingCsv(rows);
    if (outPath) {
      fs.writeFileSync(outPath, csv, 'utf8');
    } else {
      process.stdout.write(csv);
    }
    return true;
  }

  if (cmd === 'receipt' && argv[1] === 'verify') {
    const filePath = argv.slice(2).find((a) => !a.startsWith('--'));
    const expectedSigner = readFlag(argv, '--signer');
    if (!filePath) {
      process.stderr.write('Usage: nodal receipt verify <receipt.json> [--signer <G-address>]\n');
      process.exitCode = 1;
      return true;
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as SignedPaymentReceipt;
    const result = verifyReceipt(parsed, expectedSigner);
    if (result.valid) {
      process.stdout.write(
        `✅ Receipt ${parsed.receipt.id} is valid (signer: ${parsed.signer}, tx: ${parsed.receipt.txHash})\n`
      );
    } else {
      process.stderr.write(`❌ Receipt verification failed: ${result.reason}\n`);
      process.exitCode = 1;
    }
    return true;
  }

  return false;
}

if (require.main === module) {
  if (!runCliSubcommand(process.argv.slice(2))) {
    const agent = new PayFiAgent();
    const transport = config.MCP_TRANSPORT;

    if (transport === 'http') {
      startMCPHTTPServer(agent, config.MCP_PORT);
    } else {
      startMCPServer(agent);
    }
  }
}
