/**
 * backend/receipts/pdf.ts
 *
 * Zero-dependency PDF 1.4 renderer for signed payment receipts (#1147).
 * Produces a single-page Letter PDF using the built-in Helvetica font,
 * displaying amount, parties, transaction link, approval id, and signature.
 */

import type { SignedPaymentReceipt } from './index';

function escapePdfString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += maxChars) {
    lines.push(text.slice(i, i + maxChars));
  }
  return lines;
}

/** Render a signed payment receipt as a valid PDF 1.4 document buffer. */
export function renderReceiptPdf(signed: SignedPaymentReceipt): Buffer {
  const { receipt, signer, algorithm, signature } = signed;

  const lines: Array<{ text: string; size: number; bold?: boolean; gap?: number }> = [
    { text: 'Nodal AI - Payment Receipt', size: 18, bold: true, gap: 26 },
    { text: `Receipt ID: ${receipt.id}`, size: 10, gap: 15 },
    { text: `Issued At: ${receipt.issuedAt}`, size: 10, gap: 15 },
    { text: `Network: ${receipt.network}`, size: 10, gap: 15 },
    { text: `Task Type: ${receipt.taskType}`, size: 10, gap: 20 },
    { text: 'Payment Details', size: 13, bold: true, gap: 18 },
    { text: `Amount: ${receipt.amount} ${receipt.asset}`, size: 11, bold: true, gap: 16 },
    { text: `Payer (From): ${receipt.payer}`, size: 9, gap: 14 },
    { text: `Payee (To): ${receipt.payee}`, size: 9, gap: 14 },
    { text: `Approval ID: ${receipt.approvalId ?? 'N/A'}`, size: 10, gap: 14 },
  ];

  if (receipt.category) {
    lines.push({ text: `Category: ${receipt.category}`, size: 10, gap: 14 });
  }
  if (receipt.agentId) {
    lines.push({ text: `Agent ID: ${receipt.agentId}`, size: 10, gap: 14 });
  }
  if (receipt.memo) {
    lines.push({ text: `Memo: ${receipt.memo}`, size: 10, gap: 14 });
  }
  if (receipt.correlationId) {
    lines.push({ text: `Correlation ID: ${receipt.correlationId}`, size: 9, gap: 14 });
  }

  lines.push({ text: 'Transaction', size: 13, bold: true, gap: 20 });
  lines.push({ text: `TX Hash: ${receipt.txHash}`, size: 9, gap: 14 });
  lines.push({ text: `TX Link: ${receipt.txLink}`, size: 9, gap: 20 });

  lines.push({ text: 'Cryptographic Signature', size: 13, bold: true, gap: 18 });
  lines.push({ text: `Algorithm: ${algorithm}`, size: 9, gap: 14 });
  lines.push({ text: `Signer: ${signer}`, size: 9, gap: 14 });

  const sigChunks = wrapText(signature, 72);
  sigChunks.forEach((chunk, idx) => {
    lines.push({
      text: idx === 0 ? `Signature: ${chunk}` : `           ${chunk}`,
      size: 8,
      gap: 12,
    });
  });

  // Build PDF content stream (origin bottom-left, Letter 612 x 792 pt).
  const ops: string[] = ['BT'];
  let y = 740;
  for (const line of lines) {
    const font = line.bold ? '/F2' : '/F1';
    ops.push(`${font} ${line.size} Tf`);
    ops.push(`1 0 0 1 48 ${y} Tm`);
    ops.push(`(${escapePdfString(line.text)}) Tj`);
    y -= line.gap ?? 14;
    if (y < 48) break;
  }
  ops.push('ET');
  const stream = ops.join('\n');
  const streamBytes = Buffer.byteLength(stream, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  const offsets: number[] = [];
  let cursor = Buffer.byteLength(header, 'utf8');
  for (const obj of objects) {
    offsets.push(cursor);
    cursor += Buffer.byteLength(obj, 'utf8');
  }

  const xrefOffset = cursor;
  const xrefLines = [`xref\n0 ${objects.length + 1}\n`, '0000000000 65535 f \n'];
  for (const offset of offsets) {
    xrefLines.push(`${String(offset).padStart(10, '0')} 00000 n \n`);
  }

  const trailer =
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n` +
    `startxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(header + objects.join('') + xrefLines.join('') + trailer, 'utf8');
}
