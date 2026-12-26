/**
 * tests/playground.test.ts
 *
 * Playground app with a fake testnet: plan, approve once, and abuse limits.
 */

import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { Keypair } from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../apps/playground/src/app';
import { RateLimiter } from '../apps/playground/src/limits';
import { mockPlan } from '../apps/playground/src/planner';

const pay = vi.fn();
let server: Server;
let url: string;

beforeEach(async () => {
  pay.mockReset().mockResolvedValue('abc');
  const createWallet = async () => ({ agent: Keypair.random(), friend: Keypair.random() });
  server = createApp({ testnet: { createWallet, pay } }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => new Promise((resolve) => server.close(resolve)));

const post = async (path: string, body: object = {}, session = '') => {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Session': session },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
};

describe('mockPlan', () => {
  it('reads amounts and destinations', () => {
    const to = Keypair.random().publicKey();
    expect(mockPlan(`send 5 XLM to a friend and 2.5 xlm to ${to}`)).toEqual([
      { type: 'payment', amount: '5', destination: 'friend' },
      { type: 'payment', amount: '2.5', destination: to },
    ]);
  });

  it.each(['hello', 'send 101 XLM', 'send 0 XLM', `send 1 XLM to G${'A'.repeat(55)}`])(
    'refuses "%s"',
    (goal) => expect(() => mockPlan(goal)).toThrow()
  );
});

describe('app', () => {
  it('pays nothing until the plan is approved, then pays it once', async () => {
    const { session } = (await post('/api/session')).body;
    const { body: plan } = await post('/api/plan', { goal: 'send 5 XLM to a friend' }, session);
    expect(plan.source).toBe('mock');
    expect(pay).not.toHaveBeenCalled();

    const approve = () => post('/api/approve', { planId: plan.id }, session);
    expect((await approve()).body.explorerUrl).toContain('/testnet/tx/abc');
    expect((await approve()).status).toBe(409);
    expect(pay).toHaveBeenCalledOnce();
    expect(pay.mock.calls[0]![1]).toEqual(plan.steps);
  });

  it('needs a session, and limits how many one client can create', async () => {
    expect((await post('/api/plan', { goal: 'send 5 XLM' })).status).toBe(401);
    for (let i = 0; i < 5; i++) expect((await post('/api/session')).status).toBe(200);
    expect((await post('/api/session')).status).toBe(429);
  });
});

it('RateLimiter applies both limits and resets after the window', () => {
  const limiter = new RateLimiter(1, 2, 1_000);
  expect([limiter.take('a', 0), limiter.take('a', 1)]).toEqual([true, false]);
  expect([limiter.take('b', 2), limiter.take('c', 3)]).toEqual([true, false]);
  expect(limiter.take('a', 1_000)).toBe(true);
});
