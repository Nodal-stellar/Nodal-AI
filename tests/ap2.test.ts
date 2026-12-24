/**
 * tests/ap2.test.ts
 *
 * AP2 mandates: signature and constraint checks, and paying within a mandate.
 */

import { generateKeyPairSync, sign, type KeyObject } from 'crypto';
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ISSUER = 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN';
const DEST = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5';

vi.mock('../backend/config', () => ({
  config: {
    STELLAR_NETWORK: 'testnet',
    DB_PATH: ':memory:',
    X402_ASSET_CODE: 'USDC',
    X402_ASSET_ISSUER: 'GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN',
    AGENT_SPENDING_LIMIT: '100',
    SPENDING_LIMITS_MAP: new Map<string, string>(),
  },
  MAINNET_SPENDING_CAP: 10_000,
}));

import type { AgentResult } from '../backend/agent';
import { digest, type Jwk } from '../backend/ap2/jws';
import type { MandatePresentation } from '../backend/ap2/mandates';
import { payWithMandate } from '../backend/ap2/pay';
import { ErrorType } from '../backend/errors';
import { _setDb, getAuditLog, verifyAuditChain } from '../backend/persistence';

const keyPair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const user = keyPair();
const merchant = keyPair();
const agentKey = keyPair();
const jwk = (key: KeyObject) => key.export({ format: 'jwk' }) as Jwk;

const trust = {
  users: { u1: jwk(user.publicKey) },
  merchants: { m1: { k1: jwk(merchant.publicKey) } },
};

function jws(payload: object, key: KeyObject, kid: string): string {
  const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const input = `${part({ alg: 'ES256', kid })}.${part({ iat: now, exp: now + 600, ...payload })}`;
  const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' });
  return `${input}.${signature.toString('base64url')}`;
}

let orders = 0;
function direct(cents = 1250, signer = user.privateKey, kid = 'u1'): MandatePresentation {
  const total = { amount: cents, currency: 'USD' };
  const checkoutJwt = jws(
    { merchant: { id: 'm1' }, total, stellar_address: DEST, order: ++orders },
    merchant.privateKey,
    'k1'
  );
  const paymentMandate = jws(
    {
      vct: 'mandate.payment.1',
      transaction_id: digest(checkoutJwt),
      payee: { id: 'm1' },
      payment_amount: total,
      payment_instrument: { id: 'nodal', type: 'stellar' },
    },
    signer,
    kid
  );
  return { paymentMandate, checkoutJwt };
}

function open(constraints: object[]): string {
  return jws(
    { vct: 'mandate.payment.open.1', constraints, cnf: { jwk: jwk(agentKey.publicKey) } },
    user.privateKey,
    'u1'
  );
}
const autonomous = (openPaymentMandate: string, cents = 1250): MandatePresentation => ({
  ...direct(cents, agentKey.privateKey, 'agent'),
  openPaymentMandate,
});

const ok: AgentResult = { success: true, taskType: 'stellar_payment' };
const run = vi.fn();
const pay = (presentation: MandatePresentation) => payWithMandate({ run }, presentation, trust);

beforeEach(() => {
  _setDb(new Database(':memory:'));
  run.mockReset().mockResolvedValue(ok);
});

describe('direct mandates', () => {
  it('pays the signed amount to the merchant and records the mandate', async () => {
    const presentation = direct();
    expect(await pay(presentation)).toEqual(ok);

    expect(run).toHaveBeenCalledExactlyOnceWith({
      type: 'stellar_payment',
      payload: { destination: DEST, amount: '12.5000000', assetCode: 'USDC', assetIssuer: ISSUER },
      correlationId: `ap2:${digest(presentation.checkoutJwt)}`,
    });
    const [entry] = getAuditLog();
    expect(entry).toMatchObject({ eventType: 'mandate_verified', actor: 'ap2:direct' });
    expect(JSON.parse(entry!.detail!).presentation).toEqual(presentation);
    expect(verifyAuditChain().ok).toBe(true);
  });

  it.each([
    ['an untrusted signer', () => direct(1250, agentKey.privateKey, 'agent')],
    ['a forged signature', () => direct(1250, agentKey.privateKey, 'u1')],
    ['a checkout it was not signed for', () => ({ ...direct(), checkoutJwt: direct().checkoutJwt })],
  ])('refuses %s without paying', async (_label, make) => {
    await expect(pay(make())).rejects.toThrow(/AP2/);
    expect(run).not.toHaveBeenCalled();
    expect(getAuditLog()).toEqual([]);
  });

  it('pays a checkout once, even when presented concurrently', async () => {
    const presentation = direct();
    const results = await Promise.allSettled([pay(presentation), pay(presentation)]);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    expect(run).toHaveBeenCalledOnce();
  });

  it('can be retried after a failure that sent nothing, but not an unknown one', async () => {
    const fail = (errorType: string) => ({ ...ok, success: false, errorType });
    const presentation = direct();

    run.mockResolvedValueOnce(fail(ErrorType.AgentPaused));
    await pay(presentation);
    run.mockResolvedValueOnce(fail(ErrorType.UnknownError));
    await pay(presentation);

    await expect(pay(presentation)).rejects.toThrow(/already been paid/);
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('open mandates', () => {
  const range = { type: 'payment.amount_range', currency: 'USD', max: 2000 };

  it('pays within the constraints, once unless recurrence is allowed', async () => {
    const mandate = open([range]);
    await pay(autonomous(mandate));
    await expect(pay(autonomous(mandate))).rejects.toThrow(/already been used/);
    expect(run).toHaveBeenCalledOnce();
  });

  it.each([
    ['an amount over the range', [range], 2001],
    ['another payee', [{ type: 'payment.allowed_payees', allowed: [{ id: 'm2' }] }], 100],
    ['an unknown constraint', [{ type: 'payment.moon_phase' }], 100],
    [
      'an ended execution window',
      [{ type: 'payment.execution_date', not_after: '2020-01-01T00:00:00Z' }],
      100,
    ],
  ])('refuses %s', async (_label, constraints, cents) => {
    await expect(pay(autonomous(open(constraints), cents))).rejects.toThrow(/AP2/);
    expect(run).not.toHaveBeenCalled();
  });

  it('enforces a budget across recurring payments', async () => {
    const mandate = open([
      { type: 'payment.agent_recurrence', frequency: 'ON_DEMAND' },
      { type: 'payment.budget', max: 2000, currency: 'USD' },
    ]);
    await pay(autonomous(mandate, 1500));
    await expect(pay(autonomous(mandate, 501))).rejects.toThrow(/payment\.budget/);
    await pay(autonomous(mandate, 500));
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('asks a person when a checkout constraint cannot be evaluated', async () => {
    const openCheckoutMandate = jws(
      { vct: 'mandate.checkout.open.1', constraints: [{ type: 'checkout.line_items' }] },
      user.privateKey,
      'u1'
    );
    const mandate = open([
      { type: 'payment.reference', conditional_transaction_id: digest(openCheckoutMandate) },
    ]);
    await pay({ ...autonomous(mandate), openCheckoutMandate });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ requireApproval: true }));
  });
});
