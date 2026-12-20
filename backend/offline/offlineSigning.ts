/**
 * backend/offline/offlineSigning.ts
 *
 * Offline / air-gapped signing (#1170).
 *
 * 1. EXPORT a prepared (unsigned) transaction: the agent keeps its envelope and
 *    hands out the XDR plus QR-sized "frames" of it (animated QR) and a file.
 * 2. Sign on the offline machine; it returns signed XDR (or just signatures).
 * 3. IMPORT the signed XDR: it must be the SAME transaction (same hash) and every
 *    signature on it must verify against one of the expected signers. Only then
 *    is it submitted.
 *
 * The functions here are pure (no network) except `OfflineSigningService.submit`,
 * so the checks can be exercised without a node.
 */

import { createHash, randomUUID } from 'crypto';
import { Keypair, TransactionBuilder, type Transaction } from '@stellar/stellar-sdk';
import { loadAgentState, saveAgentState } from '../persistence';

const STATE_KEY = 'offline_signing_exports';
/** An export that is not imported within this time is dropped. */
export const EXPORT_TTL_MS = 24 * 60 * 60 * 1000;
/** Characters of XDR per frame; small enough for a QR code at a comfortable density. */
export const FRAME_SIZE = 300;
const FRAME_PREFIX = 'NODAL1';

export class OfflineSigningError extends Error {
  constructor(
    readonly code: 'invalid_xdr' | 'not_found' | 'expired' | 'mismatch' | 'bad_signature' | 'no_signature' | 'bad_frames',
    message: string
  ) {
    super(message);
    this.name = 'OfflineSigningError';
    Object.setPrototypeOf(this, OfflineSigningError.prototype);
  }
}

export interface OfflineExport {
  id: string;
  /** Hex hash of the prepared transaction. Signatures do not change it. */
  txHash: string;
  /** The prepared, unsigned envelope. */
  xdr: string;
  networkPassphrase: string;
  /** G-addresses whose signatures are accepted on import. */
  signers: string[];
  createdAt: number;
  expiresAt: number;
}

function parseTransaction(xdr: string, networkPassphrase: string): Transaction {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr.trim(), networkPassphrase);
  } catch {
    throw new OfflineSigningError('invalid_xdr', 'The transaction envelope could not be decoded');
  }
  if ('innerTransaction' in tx) {
    throw new OfflineSigningError('invalid_xdr', 'Fee-bump envelopes are not supported for offline signing');
  }
  return tx as Transaction;
}

/** Split an envelope into frames: `NODAL1|<id>|<index>/<count>|<chunk>`. */
export function toFrames(id: string, xdr: string, frameSize: number = FRAME_SIZE): string[] {
  const count = Math.max(1, Math.ceil(xdr.length / frameSize));
  return Array.from({ length: count }, (_, i) => `${FRAME_PREFIX}|${id}|${i + 1}/${count}|${xdr.slice(i * frameSize, (i + 1) * frameSize)}`);
}

/** Put frames back together, in any order, and say which export they belong to. */
export function fromFrames(frames: readonly string[]): { id: string; xdr: string } {
  if (frames.length === 0) throw new OfflineSigningError('bad_frames', 'No frames given');
  const parts = new Map<number, string>();
  let id = '';
  let total = 0;
  for (const raw of frames) {
    const m = /^NODAL1\|([0-9a-f-]{36})\|(\d+)\/(\d+)\|([A-Za-z0-9+/=]*)$/.exec(raw.trim());
    if (!m) throw new OfflineSigningError('bad_frames', 'A frame is not a Nodal offline-signing frame');
    const [, fid, index, count, chunk] = m as unknown as [string, string, string, string, string];
    if (id && (fid !== id || Number(count) !== total)) {
      throw new OfflineSigningError('bad_frames', 'Frames from different exports were mixed');
    }
    id = fid;
    total = Number(count);
    parts.set(Number(index), chunk);
  }
  for (let i = 1; i <= total; i++) {
    if (!parts.has(i)) throw new OfflineSigningError('bad_frames', `Frame ${i} of ${total} is missing`);
  }
  return { id, xdr: Array.from({ length: total }, (_, i) => parts.get(i + 1)!).join('') };
}

/**
 * Check a signed envelope against an export. Returns the signed transaction.
 *
 * - it must be the same transaction as the one exported (same hash), so nothing
 *   was swapped on the way to or from the offline machine;
 * - it must carry at least one signature, and EVERY signature must verify for
 *   that hash with one of the expected signers (a stray or forged signature
 *   rejects the whole import).
 */
export function verifySignedEnvelope(record: OfflineExport, signedXdr: string): Transaction {
  const signed = parseTransaction(signedXdr, record.networkPassphrase);
  if (signed.hash().toString('hex') !== record.txHash) {
    throw new OfflineSigningError('mismatch', 'The signed transaction does not match the prepared one (different hash)');
  }
  if (signed.signatures.length === 0) {
    throw new OfflineSigningError('no_signature', 'The envelope has no signatures');
  }
  const signers = record.signers.map((g) => Keypair.fromPublicKey(g));
  const hash = signed.hash();
  for (const sig of signed.signatures) {
    const ok = signers.some((kp) => kp.signatureHint().equals(sig.hint()) && kp.verify(hash, sig.signature()));
    if (!ok) {
      throw new OfflineSigningError('bad_signature', 'A signature does not verify for this transaction with any expected signer');
    }
  }
  return signed;
}

export class OfflineSigningService {
  private exports = new Map<string, OfflineExport>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  load(): void {
    try {
      const raw = loadAgentState(STATE_KEY);
      if (raw) this.exports = new Map((JSON.parse(raw) as OfflineExport[]).map((e) => [e.id, e]));
    } catch {
      this.exports = new Map();
    }
  }

  private save(): void {
    try {
      saveAgentState(STATE_KEY, JSON.stringify([...this.exports.values()]));
    } catch {
      // Best effort: exports also live in memory.
    }
  }

  private prune(): void {
    const now = this.now();
    for (const [id, e] of this.exports) if (e.expiresAt <= now) this.exports.delete(id);
  }

  /** Register a prepared transaction for offline signing. */
  create(xdr: string, networkPassphrase: string, signers: string[]): OfflineExport & { frames: string[] } {
    this.prune();
    const tx = parseTransaction(xdr, networkPassphrase);
    const id = randomUUID();
    const createdAt = this.now();
    const record: OfflineExport = {
      id,
      txHash: tx.hash().toString('hex'),
      // The offline machine signs the unsigned envelope.
      xdr: tx.toXDR(),
      networkPassphrase,
      signers: [...new Set(signers)],
      createdAt,
      expiresAt: createdAt + EXPORT_TTL_MS,
    };
    this.exports.set(id, record);
    this.save();
    return { ...record, frames: toFrames(id, record.xdr) };
  }

  list(): OfflineExport[] {
    this.prune();
    return [...this.exports.values()];
  }

  get(id: string): OfflineExport {
    this.prune();
    const record = this.exports.get(id);
    if (!record) throw new OfflineSigningError('not_found', 'No pending export with this id (it may have expired)');
    return record;
  }

  /** Verify a signed envelope for export `id`, and mark the export used. */
  accept(id: string, signedXdr: string): Transaction {
    const record = this.get(id);
    const signed = verifySignedEnvelope(record, signedXdr);
    this.exports.delete(id);
    this.save();
    return signed;
  }
}

export const offlineSigning = new OfflineSigningService();

/** Short fingerprint to show next to an export so people can compare it on both machines. */
export function fingerprint(txHash: string): string {
  return createHash('sha256').update(txHash).digest('hex').slice(0, 8);
}
