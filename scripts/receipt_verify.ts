/**
 * scripts/receipt_verify.ts
 *
 * Offline verification CLI for signed payment receipts (#1147).
 *
 * Usage:
 *   npm run receipt:verify -- ./receipt.json
 *   npm run receipt:verify -- ./receipt.json --signer G...
 */

import * as fs from 'fs';
import { verifyReceipt, type SignedPaymentReceipt } from '../backend/receipts';

const args = process.argv.slice(2);
const filePath = args.find((a) => !a.startsWith('--'));
const signerIdx = args.indexOf('--signer');
const expectedSigner = signerIdx !== -1 ? args[signerIdx + 1] : undefined;

if (!filePath) {
  process.stderr.write('Usage: receipt_verify <receipt.json> [--signer <G-address>]\n');
  process.exit(1);
}

try {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw) as SignedPaymentReceipt;
  const result = verifyReceipt(parsed, expectedSigner);
  if (result.valid) {
    process.stdout.write(
      `✅ Receipt ${parsed.receipt.id} is valid (signer: ${parsed.signer}, tx: ${parsed.receipt.txHash})\n`
    );
  } else {
    process.stderr.write(`❌ Receipt verification failed: ${result.reason}\n`);
    process.exitCode = 1;
  }
} catch (err) {
  process.stderr.write(
    `❌ Failed to read receipt: ${err instanceof Error ? err.message : String(err)}\n`
  );
  process.exitCode = 1;
}
