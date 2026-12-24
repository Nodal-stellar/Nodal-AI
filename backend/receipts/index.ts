/**
 * backend/receipts/index.ts
 *
 * Signed payment receipts for settled payments (#1147).
 * Each receipt is canonicalized deterministically, signed with the agent's
 * Ed25519 key (verifiable offline), and exportable as JSON or PDF.
 */

import { randomUUID } from 'crypto';
import { Keypair } from '@stellar/stellar-sdk';
import type { Signer } from '../signer';

export { renderReceiptPdf } from './pdf';

export interface PaymentReceiptPayload {
  version: 1;
  id: string;
  issuedAt: string;
  network: string;
  taskType: string;
  payer: string;
  payee: string;
  amount: string;
  asset: string;
  txHash: string;
  txLink: string;
  memo?: string;
  category?: string;
  approvalId?: string;
  agentId?: string;
  correlationId?: string;
}

export interface SignedPaymentReceipt {
  receipt: PaymentReceiptPayload;
  signer: string;
  algorithm: 'ed25519';
  /** Hex-encoded Ed25519 signature over `canonicalizeReceipt(receipt)`. */
  signature: string;
}

export interface ReceiptVerificationResult {
  valid: boolean;
  reason?: string;
}

/** Build a Stellar Expert explorer link for a transaction hash on the given network. */
export function buildTxLink(txHash: string, network: string): string {
  const segment = network === 'mainnet' ? 'public' : network;
  return `https://stellar.expert/explorer/${encodeURIComponent(segment)}/tx/${encodeURIComponent(txHash)}`;
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

/** Deterministic JSON representation used as the Ed25519 signing input. */
export function canonicalizeReceipt(receipt: PaymentReceiptPayload): string {
  return JSON.stringify(sortKeys(receipt));
}

/** Sign a receipt payload with the agent's `Signer`. */
export function signReceipt(receipt: PaymentReceiptPayload, signer: Signer): SignedPaymentReceipt {
  const canonical = canonicalizeReceipt(receipt);
  const signature = signer.sign(Buffer.from(canonical, 'utf8')).toString('hex');
  return {
    receipt,
    signer: signer.publicKey(),
    algorithm: 'ed25519',
    signature,
  };
}

/** Create and sign a payment receipt in one call. */
export function createSignedReceipt(
  input: Omit<PaymentReceiptPayload, 'version' | 'id' | 'issuedAt' | 'txLink'> & {
    id?: string;
    issuedAt?: string;
    txLink?: string;
  },
  signer: Signer
): SignedPaymentReceipt {
  const receipt: PaymentReceiptPayload = {
    version: 1,
    id: input.id ?? randomUUID(),
    issuedAt: input.issuedAt ?? new Date().toISOString(),
    network: input.network,
    taskType: input.taskType,
    payer: input.payer,
    payee: input.payee,
    amount: input.amount,
    asset: input.asset,
    txHash: input.txHash,
    txLink: input.txLink ?? buildTxLink(input.txHash, input.network),
    ...(input.memo !== undefined ? { memo: input.memo } : {}),
    ...(input.category !== undefined ? { category: input.category } : {}),
    ...(input.approvalId !== undefined ? { approvalId: input.approvalId } : {}),
    ...(input.agentId !== undefined ? { agentId: input.agentId } : {}),
    ...(input.correlationId !== undefined ? { correlationId: input.correlationId } : {}),
  };
  return signReceipt(receipt, signer);
}

/**
 * Verify a signed payment receipt offline using the embedded signer G-address
 * (and optionally check that it matches `expectedSigner`).
 */
export function verifyReceipt(
  signed: SignedPaymentReceipt,
  expectedSigner?: string
): ReceiptVerificationResult {
  if (!signed || typeof signed !== 'object' || !signed.receipt || typeof signed.receipt !== 'object') {
    return { valid: false, reason: 'Missing receipt payload' };
  }
  if (signed.algorithm !== 'ed25519') {
    return { valid: false, reason: `Unsupported signature algorithm: ${String(signed.algorithm)}` };
  }
  if (typeof signed.signer !== 'string' || !signed.signer.startsWith('G')) {
    return { valid: false, reason: 'Invalid signer public key' };
  }
  if (expectedSigner && signed.signer !== expectedSigner) {
    return {
      valid: false,
      reason: `Signer mismatch: expected ${expectedSigner}, got ${signed.signer}`,
    };
  }
  if (typeof signed.signature !== 'string' || !/^[0-9a-fA-F]{128}$/.test(signed.signature)) {
    return { valid: false, reason: 'Invalid signature encoding (expected 64-byte hex)' };
  }

  try {
    const keypair = Keypair.fromPublicKey(signed.signer);
    const data = Buffer.from(canonicalizeReceipt(signed.receipt), 'utf8');
    const sig = Buffer.from(signed.signature, 'hex');
    const ok = keypair.verify(data, sig);
    return ok ? { valid: true } : { valid: false, reason: 'Signature does not match receipt contents' };
  } catch (err) {
    return {
      valid: false,
      reason: `Verification error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
