import { describe, it, expect } from 'vitest';
import {
  decodeProof,
  encodeProof,
  memoForNonce,
  toStroops,
  verifyPayment,
  type DemoChallenge,
  type DemoProof,
  type ObservedPayment,
} from '../backend/cli/demo';

const ISSUER = 'GA' + 'I'.repeat(54);
const SELLER = 'GA' + 'S'.repeat(54);
const BUYER = 'GA' + 'B'.repeat(54);
const NONCE = '6f1c1a3e-8f7b-4a0e-9a62-0f3a5b8c9d10';
const HASH = 'c'.repeat(64);

const challenge = (over: Partial<DemoChallenge> = {}): DemoChallenge => ({
  resource: 'http://127.0.0.1/premium/forecast',
  amount: '0.5000000',
  assetCode: 'USDC',
  assetIssuer: ISSUER,
  payTo: SELLER,
  nonce: NONCE,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
  network: 'stellar:testnet',
  ...over,
});

const proof: DemoProof = {
  protocol: 'x402',
  network: 'stellar:testnet',
  txHash: HASH,
  nonce: NONCE,
  payer: BUYER,
};

const payment = (over: Partial<ObservedPayment> = {}): ObservedPayment => ({
  successful: true,
  memo: memoForNonce(NONCE),
  from: BUYER,
  to: SELLER,
  assetCode: 'USDC',
  assetIssuer: ISSUER,
  amount: '0.5',
  ...over,
});

describe('demo x402 helpers', () => {
  it('derives a 28-char memo like X402PaymentTool', () => {
    expect(memoForNonce(NONCE)).toMatch(/^[0-9a-f]{28}$/);
  });

  it('round-trips proofs and rejects malformed ones', () => {
    expect(decodeProof(encodeProof(proof))).toEqual(proof);
    expect(decodeProof('not base64 json')).toBeNull();
    expect(decodeProof(encodeProof({ ...proof, txHash: 'nope' }))).toBeNull();
  });

  it('compares amounts in stroops', () => {
    expect(toStroops('0.5')).toBe(toStroops('0.5000000'));
    expect(toStroops('12.0000001')).toBe(120_000_001n);
    expect(() => toStroops('-1')).toThrow();
  });

  it('accepts a matching payment', () => {
    expect(verifyPayment(challenge(), proof, payment())).toBeNull();
  });

  it.each<[string, DemoChallenge, ObservedPayment | null, DemoProof?]>([
    ['nonce mismatch', challenge({ nonce: 'other' }), payment()],
    ['challenge expired', challenge({ expiresAt: new Date(0).toISOString() }), payment()],
    ['no payment operation in transaction', challenge(), null],
    ['transaction failed', challenge(), payment({ successful: false })],
    ['memo does not match nonce', challenge(), payment({ memo: 'x' })],
    ['wrong destination', challenge(), payment({ to: BUYER })],
    ['payer mismatch', challenge(), payment({ from: SELLER })],
    ['wrong asset', challenge(), payment({ assetIssuer: SELLER })],
    ['amount too low', challenge(), payment({ amount: '0.4999999' })],
    ['network mismatch', challenge(), payment(), { ...proof, network: 'stellar:pubnet' }],
  ])('rejects: %s', (reason, c, p, pr = proof) => {
    expect(verifyPayment(c, pr, p)).toBe(reason);
  });
});
