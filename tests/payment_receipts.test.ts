import { describe, it, expect } from 'vitest';
import { Keypair } from '@stellar/stellar-sdk';
import { KeypairSigner } from '../backend/signer';
import {
  createSignedReceipt,
  renderReceiptPdf,
  verifyReceipt,
} from '../backend/receipts';

describe('Signed payment receipts (#1147)', () => {
  it('signs a receipt and verifies it offline, rejecting tampering or wrong signer', () => {
    const kp = Keypair.random();
    const signer = new KeypairSigner(kp);

    const signed = createSignedReceipt(
      {
        network: 'testnet',
        taskType: 'stellar_payment',
        payer: kp.publicKey(),
        payee: Keypair.random().publicKey(),
        amount: '25.5',
        asset: 'USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5',
        txHash: 'a'.repeat(64),
        approvalId: 'appr-12345',
        category: 'data APIs',
      },
      signer
    );

    expect(verifyReceipt(signed)).toEqual({ valid: true });
    expect(verifyReceipt(signed, kp.publicKey())).toEqual({ valid: true });

    const other = Keypair.random().publicKey();
    expect(verifyReceipt(signed, other).valid).toBe(false);

    const tampered = {
      ...signed,
      receipt: { ...signed.receipt, amount: '9999' },
    };
    expect(verifyReceipt(tampered).valid).toBe(false);
  });

  it('renders a PDF containing amount, parties, tx link, and approval id', () => {
    const kp = Keypair.random();
    const payee = Keypair.random().publicKey();
    const signer = new KeypairSigner(kp);

    const signed = createSignedReceipt(
      {
        network: 'testnet',
        taskType: 'stellar_payment',
        payer: kp.publicKey(),
        payee,
        amount: '42.00',
        asset: 'XLM',
        txHash: 'b'.repeat(64),
        approvalId: 'appr-98765',
      },
      signer
    );

    const pdf = renderReceiptPdf(signed);
    const text = pdf.toString('utf8');

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('42.00 XLM');
    expect(text).toContain(kp.publicKey());
    expect(text).toContain(payee);
    expect(text).toContain(`https://stellar.expert/explorer/testnet/tx/${'b'.repeat(64)}`);
    expect(text).toContain('appr-98765');
    expect(text).toContain('%%EOF');
  });
});
