/**
 * backend/tools/PaymentRequestTool.ts
 *
 * Issue #1150: Payment request links and QR codes (SEP-7) so humans can pay an agent.
 *
 * Generates SEP-7 `web+stellar:pay` URIs with amount, asset, memo, network_passphrase
 * (for testnet/futurenet compatibility with Freighter & Lobstr), and optional callback,
 * together with SVG and PNG QR codes.
 *
 * Tracks pending requests in agent_state persistence and automatically marks requests
 * as `paid` when a matching incoming payment arrives via the payment trigger listener.
 */

import { randomBytes } from 'crypto';
import { deflateSync } from 'zlib';
import { Networks } from '@stellar/stellar-sdk';
import { z } from 'zod';
import { config } from '../config';
import { resolveNetworkPassphrase } from '../rpc_client';
import { createLogger } from '../utils/logger';
import { tryToStroops } from '../utils/amount';
import { stellarPublicKeySchema } from '../utils/stellarSchemas';
import {
  saveAgentState,
  loadAgentState,
  listAgentStateByPrefix,
} from '../persistence';

const log = createLogger('payment-request');

export const PAYMENT_REQUEST_STATE_PREFIX = 'payment_request:';

// ─── Schemas & Types ──────────────────────────────────────────────────────────

export type Sep7MemoType = 'MEMO_TEXT' | 'MEMO_ID' | 'MEMO_HASH' | 'MEMO_RETURN';

export const PaymentRequestInputSchema = z
  .object({
    /** Destination Stellar G-address. Defaults to the agent's own public key. */
    destination: stellarPublicKeySchema('destination').optional(),
    /** Optional positive Stellar decimal amount, e.g. "10" or "25.50". */
    amount: z
      .string()
      .regex(/^(?!0(\.0+)?$)\d+(\.\d{1,7})?$/, 'amount must be a positive Stellar decimal')
      .refine((v) => {
        const s = tryToStroops(v);
        return s !== null && s > 0n;
      }, 'amount must be greater than zero')
      .optional(),
    /** Asset code (e.g. "XLM", "USDC"). Defaults to "XLM" (native). */
    assetCode: z.string().min(1).max(12).optional(),
    /** Asset issuer G-address. Required when assetCode is set and not "XLM". */
    assetIssuer: stellarPublicKeySchema('assetIssuer').optional(),
    /** Optional memo to match incoming payments. Auto-generated if omitted. */
    memo: z.string().min(1).max(64).optional(),
    /** SEP-7 memo type. Defaults to "MEMO_TEXT". */
    memoType: z.enum(['MEMO_TEXT', 'MEMO_ID', 'MEMO_HASH', 'MEMO_RETURN']).optional(),
    /** Optional SEP-7 callback URL (http/https, normalized with `url:` prefix). */
    callback: z
      .string()
      .refine(
        (v) => {
          const raw = v.startsWith('url:') ? v.slice(4) : v;
          try {
            const parsed = new URL(raw);
            return parsed.protocol === 'https:' || parsed.protocol === 'http:';
          } catch {
            return false;
          }
        },
        'callback must be a valid http(s) URL (optionally prefixed with "url:")'
      )
      .optional(),
    /** Optional human-readable message shown in wallets (max 300 chars per SEP-7). */
    msg: z.string().max(300).optional(),
    /** Optional explicit network passphrase override. */
    networkPassphrase: z.string().min(1).optional(),
    /** Optional expiry duration in seconds from creation. */
    expiresInSec: z.number().int().positive().max(86_400 * 30).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.assetCode && input.assetCode !== 'XLM' && !input.assetIssuer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['assetIssuer'],
        message: 'assetIssuer is required for non-XLM assets',
      });
    }
    const effectiveMemoType = input.memoType ?? 'MEMO_TEXT';
    if (
      effectiveMemoType === 'MEMO_TEXT' &&
      input.memo !== undefined &&
      Buffer.byteLength(input.memo, 'utf8') > 28
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['memo'],
        message: 'MEMO_TEXT must not exceed 28 UTF-8 bytes',
      });
    }
  });

export type PaymentRequestInput = z.input<typeof PaymentRequestInputSchema>;

export type PaymentRequestStatus = 'pending' | 'paid' | 'expired';

export interface PaymentRequestRecord {
  id: string;
  uri: string;
  destination: string;
  amount?: string;
  assetCode: string;
  assetIssuer?: string;
  memo: string;
  memoType: Sep7MemoType;
  callback?: string;
  msg?: string;
  network: string;
  networkPassphrase?: string;
  status: PaymentRequestStatus;
  createdAt: string;
  expiresAt?: string;
  paidAt?: string;
  txHash?: string;
  payer?: string;
  paidAmount?: string;
  qrSvg: string;
  qrPngDataUrl: string;
}

export interface IncomingPaymentMatch {
  destination?: string;
  from?: string;
  amount: string;
  assetCode: string;
  assetIssuer?: string;
  memo?: string;
  txHash?: string;
}

// ─── SEP-7 URI builder ────────────────────────────────────────────────────────

/**
 * Build a SEP-7 `web+stellar:pay` URI.
 * Uses RFC-3986 percent-encoding (`%20` for spaces) for full compatibility
 * with Freighter, Lobstr, and other SEP-7 wallets.
 */
export function buildSep7PayUri(params: {
  destination: string;
  amount?: string;
  assetCode?: string;
  assetIssuer?: string;
  memo?: string;
  memoType?: Sep7MemoType;
  callback?: string;
  msg?: string;
  networkPassphrase?: string;
}): string {
  const entries: Array<[string, string]> = [['destination', params.destination]];

  if (params.amount) {
    entries.push(['amount', params.amount]);
  }
  if (params.assetCode && params.assetCode !== 'XLM') {
    entries.push(['asset_code', params.assetCode]);
    if (params.assetIssuer) {
      entries.push(['asset_issuer', params.assetIssuer]);
    }
  }
  if (params.memo) {
    entries.push(['memo', params.memo]);
    entries.push(['memo_type', params.memoType ?? 'MEMO_TEXT']);
  }
  if (params.callback) {
    const normalized = params.callback.startsWith('url:')
      ? params.callback
      : `url:${params.callback}`;
    entries.push(['callback', normalized]);
  }
  if (params.msg) {
    entries.push(['msg', params.msg]);
  }
  // Per SEP-7, network_passphrase is omitted for mainnet and included for testnet/futurenet
  if (params.networkPassphrase && params.networkPassphrase !== Networks.PUBLIC) {
    entries.push(['network_passphrase', params.networkPassphrase]);
  }

  const query = entries
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  return `web+stellar:pay?${query}`;
}

// ─── Pure-TS QR Code Encoder (Byte Mode, ECC Level L, Versions 1–14) ──────────

// [version, totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCwGroup1, numBlocksGroup2, dataCwGroup2]
const QR_VERSION_TABLE: ReadonlyArray<
  readonly [number, number, number, number, number, number, number]
> = [
  [1, 26, 7, 1, 19, 0, 0],
  [2, 44, 10, 1, 34, 0, 0],
  [3, 70, 15, 1, 55, 0, 0],
  [4, 100, 20, 1, 80, 0, 0],
  [5, 134, 26, 1, 108, 0, 0],
  [6, 172, 18, 2, 68, 0, 0],
  [7, 196, 20, 2, 78, 0, 0],
  [8, 242, 24, 2, 97, 0, 0],
  [9, 292, 30, 2, 116, 0, 0],
  [10, 346, 18, 2, 68, 2, 69],
  [11, 404, 20, 4, 81, 0, 0],
  [12, 466, 24, 2, 92, 2, 93],
  [13, 532, 26, 4, 107, 0, 0],
  [14, 581, 30, 3, 115, 1, 116],
];

const ALIGNMENT_PATTERNS: Readonly<Record<number, readonly number[]>> = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
};

// GF(256) with primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly: Uint8Array = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ rem[0]!;
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j]! ^= gfMul(gen[j + 1]!, factor);
      }
    }
  }
  return rem;
}

function bchFormatBits(ecLevelBits: number, mask: number): number {
  const data = (ecLevelBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i--) {
    if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version: number): number {
  let rem = version << 12;
  for (let i = 17; i >= 12; i--) {
    if (rem & (1 << i)) rem ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | rem;
}

/**
 * Encode UTF-8 text into a boolean QR matrix (true = dark module).
 */
export function encodeQrMatrix(text: string): boolean[][] {
  const bytes = Buffer.from(text, 'utf8');

  // Pick smallest version (ECC Level L) that fits byte-mode payload
  let spec: (typeof QR_VERSION_TABLE)[number] | undefined;
  for (const row of QR_VERSION_TABLE) {
    const [ver, , , b1, d1, b2, d2] = row;
    const totalDataCw = b1 * d1 + b2 * d2;
    const headerBits = 4 + (ver <= 9 ? 8 : 16);
    if (headerBits + bytes.length * 8 <= totalDataCw * 8) {
      spec = row;
      break;
    }
  }
  if (!spec) {
    throw new Error(`QR payload too long (${bytes.length} bytes; max 458 bytes)`);
  }

  const [version, , ecPerBlock, b1, d1, b2, d2] = spec;
  const totalDataCw = b1 * d1 + b2 * d2;
  const size = version * 4 + 17;

  // Build data bit stream: mode=0100 (Byte), length, bytes, terminator, padding
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);
  const maxBits = totalDataCw * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = new Uint8Array(totalDataCw);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | (bits[i + j] ?? 0);
    dataCw[byteIdx++] = val;
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < totalDataCw) {
    dataCw[byteIdx++] = padBytes[padIdx++ & 1]!;
  }

  // Split into RS blocks & interleave
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < b1; i++) {
    const blk = dataCw.subarray(offset, offset + d1);
    offset += d1;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, ecPerBlock));
  }
  for (let i = 0; i < b2; i++) {
    const blk = dataCw.subarray(offset, offset + d2);
    offset += d2;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, ecPerBlock));
  }

  const finalCw: number[] = [];
  const maxDataLen = Math.max(d1, d2);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalCw.push(blk[i]!);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      finalCw.push(ec[i]!);
    }
  }

  // Initialize matrix & function-module mask
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r]![c] = dark;
      isFunction[r]![c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const dark =
          r >= 0 &&
          r <= 6 &&
          c >= 0 &&
          c <= 6 &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFn(top + r, left + c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const alignPos = ALIGNMENT_PATTERNS[version] ?? [];
  for (const r of alignPos) {
    for (const c of alignPos) {
      if (isFunction[r]![c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info areas & dark module
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFn(8, i, false);
      setFn(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(size - 8, 8, true);

  // Version info (versions >= 7)
  if (version >= 7) {
    const vBits = bchVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(a, b, dark);
      setFn(b, a, dark);
    }
  }

  // Place data bits in upward/downward zigzag
  let bitIndex = 0;
  const totalBits = finalCw.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunction[r]![c]) {
          let dark = false;
          if (bitIndex < totalBits) {
            dark = ((finalCw[bitIndex >>> 3]! >>> (7 - (bitIndex & 7))) & 1) === 1;
            bitIndex++;
          }
          // Apply mask pattern 0: (r + c) % 2 === 0
          modules[r]![c] = (r + c) % 2 === 0 ? !dark : dark;
        }
      }
    }
  }

  // Write format info for ECC Level L (01) and Mask 0 (000)
  const fmt = bchFormatBits(0b01, 0);
  for (let i = 0; i <= 5; i++) setFn(8, i, ((fmt >>> i) & 1) === 1);
  setFn(8, 7, ((fmt >>> 6) & 1) === 1);
  setFn(8, 8, ((fmt >>> 7) & 1) === 1);
  setFn(7, 8, ((fmt >>> 8) & 1) === 1);
  for (let i = 9; i < 15; i++) setFn(14 - i, 8, ((fmt >>> i) & 1) === 1);
  for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, ((fmt >>> i) & 1) === 1);
  for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, ((fmt >>> i) & 1) === 1);

  return modules;
}

/** Render QR matrix to a crisp SVG string. */
export function renderQrSvg(matrix: boolean[][], moduleSize = 6, margin = 4): string {
  const n = matrix.length;
  const dim = (n + margin * 2) * moduleSize;
  const rects: string[] = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r]![c]) {
        const x = (c + margin) * moduleSize;
        const y = (r + margin) * moduleSize;
        rects.push(`<rect x="${x}" y="${y}" width="${moduleSize}" height="${moduleSize}"/>`);
      }
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" ` +
    `width="${dim}" height="${dim}" shape-rendering="crispEdges">` +
    `<rect width="100%" height="100%" fill="#ffffff"/>` +
    `<g fill="#000000">${rects.join('')}</g></svg>`
  );
}

// CRC32 table for PNG chunk checksums
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/** Render QR matrix to a valid grayscale PNG buffer (zero external dependencies). */
export function renderQrPng(matrix: boolean[][], moduleSize = 6, margin = 4): Buffer {
  const n = matrix.length;
  const dim = (n + margin * 2) * moduleSize;
  const raw = Buffer.alloc(dim * (dim + 1));

  for (let y = 0; y < dim; y++) {
    const rowStart = y * (dim + 1);
    raw[rowStart] = 0; // PNG filter type 0 (None)
    const mr = Math.floor(y / moduleSize) - margin;
    for (let x = 0; x < dim; x++) {
      const mc = Math.floor(x / moduleSize) - margin;
      const dark = mr >= 0 && mr < n && mc >= 0 && mc < n && matrix[mr]![mc];
      raw[rowStart + 1 + x] = dark ? 0x00 : 0xff;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(dim, 0);
  ihdr.writeUInt32BE(dim, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // color type: grayscale
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ─── Store helpers ────────────────────────────────────────────────────────────

function savePaymentRequest(record: PaymentRequestRecord): void {
  saveAgentState(`${PAYMENT_REQUEST_STATE_PREFIX}${record.id}`, JSON.stringify(record));
}

export function getPaymentRequest(id: string): PaymentRequestRecord | undefined {
  const raw = loadAgentState(`${PAYMENT_REQUEST_STATE_PREFIX}${id}`);
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as PaymentRequestRecord;
  } catch {
    return undefined;
  }
}

export function listPaymentRequests(status?: PaymentRequestStatus): PaymentRequestRecord[] {
  const rows = listAgentStateByPrefix(PAYMENT_REQUEST_STATE_PREFIX);
  const records: PaymentRequestRecord[] = [];
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.value) as PaymentRequestRecord;
      if (!status || parsed.status === status) {
        records.push(parsed);
      }
    } catch {
      // ignore malformed entries
    }
  }
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Mark a payment request as paid (idempotent if already paid).
 */
export function markPaymentRequestPaid(
  id: string,
  payment: { txHash?: string; payer?: string; amount?: string }
): PaymentRequestRecord | undefined {
  const record = getPaymentRequest(id);
  if (!record) return undefined;
  if (record.status === 'paid') return record;

  const updated: PaymentRequestRecord = {
    ...record,
    status: 'paid',
    paidAt: new Date().toISOString(),
    ...(payment.txHash ? { txHash: payment.txHash } : {}),
    ...(payment.payer ? { payer: payment.payer } : {}),
    ...(payment.amount ? { paidAmount: payment.amount } : {}),
  };
  savePaymentRequest(updated);
  log.info({ requestId: id, txHash: payment.txHash, payer: payment.payer }, 'SEP-7 payment request marked paid');
  return updated;
}

/**
 * Match an incoming on-chain payment against all pending payment requests and
 * mark matching ones as `paid`. Called automatically by the incoming-payment
 * trigger listener.
 */
export function matchIncomingPaymentRequests(
  payment: IncomingPaymentMatch
): PaymentRequestRecord[] {
  const pending = listPaymentRequests('pending');
  const now = Date.now();
  const matched: PaymentRequestRecord[] = [];

  for (const req of pending) {
    if (req.expiresAt && new Date(req.expiresAt).getTime() <= now) {
      savePaymentRequest({ ...req, status: 'expired' });
      continue;
    }

    // Destination check (if provided)
    if (payment.destination && payment.destination !== req.destination) {
      continue;
    }

    // Asset check
    if (payment.assetCode !== req.assetCode) {
      continue;
    }
    if (req.assetCode !== 'XLM' && req.assetIssuer && payment.assetIssuer !== req.assetIssuer) {
      continue;
    }

    // Memo check: if the incoming payment carries a memo, it must match req.memo.
    // If no memo is present on the event, match by exact requested amount when available.
    if (payment.memo !== undefined) {
      if (payment.memo !== req.memo) continue;
    } else if (!req.amount) {
      continue;
    }

    // Amount check (if request specified an amount, require incoming >= requested)
    if (req.amount) {
      const reqStroops = tryToStroops(req.amount);
      const paidStroops = tryToStroops(payment.amount);
      if (reqStroops === null || paidStroops === null || paidStroops < reqStroops) {
        continue;
      }
    }

    const updated = markPaymentRequestPaid(req.id, {
      txHash: payment.txHash,
      payer: payment.from,
      amount: payment.amount,
    });
    if (updated) {
      matched.push(updated);
    }
  }

  return matched;
}

// ─── Tool class ───────────────────────────────────────────────────────────────

export class PaymentRequestTool {
  async execute(rawInput: PaymentRequestInput): Promise<PaymentRequestRecord> {
    const input = PaymentRequestInputSchema.parse(rawInput);

    const id = `payreq_${randomBytes(6).toString('hex')}`;
    const destination = input.destination ?? config.AGENT_PUBLIC_KEY;
    const assetCode = input.assetCode ?? 'XLM';
    const assetIssuer = assetCode === 'XLM' ? undefined : input.assetIssuer;
    const memoType: Sep7MemoType = input.memoType ?? 'MEMO_TEXT';
    const memo = input.memo ?? `req_${id.slice(-8)}`;
    const networkPassphrase = input.networkPassphrase ?? resolveNetworkPassphrase();
    const callback = input.callback
      ? input.callback.startsWith('url:')
        ? input.callback
        : `url:${input.callback}`
      : undefined;

    const uri = buildSep7PayUri({
      destination,
      amount: input.amount,
      assetCode,
      assetIssuer,
      memo,
      memoType,
      callback,
      msg: input.msg,
      networkPassphrase,
    });

    const matrix = encodeQrMatrix(uri);
    const qrSvg = renderQrSvg(matrix);
    const qrPng = renderQrPng(matrix);
    const qrPngDataUrl = `data:image/png;base64,${qrPng.toString('base64')}`;

    const createdAt = new Date().toISOString();
    const expiresAt = input.expiresInSec
      ? new Date(Date.now() + input.expiresInSec * 1000).toISOString()
      : undefined;

    const record: PaymentRequestRecord = {
      id,
      uri,
      destination,
      ...(input.amount ? { amount: input.amount } : {}),
      assetCode,
      ...(assetIssuer ? { assetIssuer } : {}),
      memo,
      memoType,
      ...(callback ? { callback } : {}),
      ...(input.msg ? { msg: input.msg } : {}),
      network: config.STELLAR_NETWORK,
      ...(networkPassphrase !== Networks.PUBLIC ? { networkPassphrase } : {}),
      status: 'pending',
      createdAt,
      ...(expiresAt ? { expiresAt } : {}),
      qrSvg,
      qrPngDataUrl,
    };

    savePaymentRequest(record);
    log.info({ requestId: id, destination, amount: input.amount, assetCode, memo }, 'SEP-7 payment request created');
    return record;
  }

  get(id: string): PaymentRequestRecord | undefined {
    return getPaymentRequest(id);
  }

  list(status?: PaymentRequestStatus): PaymentRequestRecord[] {
    return listPaymentRequests(status);
  }

  markPaid(
    id: string,
    payment: { txHash?: string; payer?: string; amount?: string }
  ): PaymentRequestRecord | undefined {
    return markPaymentRequestPaid(id, payment);
  }

  handleIncomingPayment(payment: IncomingPaymentMatch): PaymentRequestRecord[] {
    return matchIncomingPaymentRequests(payment);
  }
}
