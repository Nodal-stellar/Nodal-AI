/**
 * tests/a2a.test.ts
 *
 * A2A agent card, task endpoint and client. The paywall is a stub that asks for
 * an `x-paid` header, so no facilitator or network is needed.
 */

import type { Server } from 'http';
import type { AddressInfo } from 'net';
import express, { type NextFunction, type Request, type Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../backend/config', () => ({
  config: { STELLAR_NETWORK: 'testnet', X402_ASSET_CODE: 'USDC' },
}));
vi.mock('../backend/agent', () => ({ VALUE_MOVING_TASK_TYPES: new Set(['stellar_payment']) }));
vi.mock('../backend/kill_switch', () => ({ isPaused: () => paused }));
vi.mock('../backend/x402/middleware', async () => ({
  readLimitedBody: (res: globalThis.Response) => res.text(),
  nodalPaywall: () => async (req: Request, res: Response, next: NextFunction) => {
    if (req.get('x-paid')) next();
    else res.status(402).json({});
  },
}));

import { callA2AAgent, createA2ARouter, fetchAgentCard, skillPrice, type A2ASkill } from '../backend/a2a';

let paused = false;
let server: Server;
let url: string;
const run = vi.fn();
const handler = vi.fn();

const skill = (over: object): A2ASkill =>
  ({ id: 'echo', name: 'Echo', description: 'd', tags: [], handler, ...over }) as A2ASkill;

beforeEach(async () => {
  paused = false;
  run.mockReset().mockResolvedValue({ success: true, taskType: 'account_info', data: { ok: 1 } });
  handler.mockReset().mockResolvedValue('hello');

  const app = express();
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  app.use(
    createA2ARouter(
      { run },
      {
        name: 'Seller',
        description: 'd',
        version: '1.0.0',
        publicUrl: url,
        skills: [
          skill({ price: '0.01' }),
          skill({ id: 'account', taskType: 'account_info', handler: undefined }),
        ].map((s) => {
          if ('taskType' in s) delete (s as { handler?: unknown }).handler;
          return s;
        }),
      }
    )
  );
});
afterEach(() => new Promise((resolve) => server.close(resolve)));

const rpc = async (method: string, params: unknown, headers: Record<string, string> = {}) => {
  const res = await fetch(`${url}/a2a`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }),
  });
  return { status: res.status, body: (await res.json()) as any };
};
const send = (skillId: string, headers?: Record<string, string>) =>
  rpc(
    'SendMessage',
    { message: { messageId: 'm', role: 'ROLE_USER', parts: [{ data: { a: 1 } }], metadata: { skillId } } },
    headers
  );

describe('server', () => {
  it('serves the card at both paths, with prices', async () => {
    const card = await fetchAgentCard(url);
    expect(card.skills.map((s) => s.id)).toEqual(['echo', 'account']);
    expect(skillPrice(card, 'echo')).toMatchObject({ price: '0.01', asset: 'USDC' });
    expect(skillPrice(card, 'account')).toBeUndefined();
    expect(await (await fetch(`${url}/.well-known/agent.json`)).json()).toEqual(card);
  });

  it('charges for a paid skill before running it', async () => {
    expect((await send('echo')).status).toBe(402);
    expect(handler).not.toHaveBeenCalled();

    const { body } = await send('echo', { 'x-paid': '1' });
    const { task } = body.result;
    expect(task.status.state).toBe('TASK_STATE_COMPLETED');
    expect(task.artifacts[0].parts).toEqual([{ text: 'hello' }]);
    expect((await rpc('GetTask', { id: task.id })).body.result).toEqual(task);
  });

  it('runs a free task-type skill with the message data as payload', async () => {
    const { body } = await send('account');
    expect(run).toHaveBeenCalledWith({ type: 'account_info', payload: { a: 1 } });
    expect(body.result.task.artifacts[0].parts).toEqual([{ data: { ok: 1 } }]);
  });

  it('rejects bad requests before payment', async () => {
    expect((await send('nope')).body.error.code).toBe(-32602);
    expect((await rpc('SendMessage', {})).body.error.code).toBe(-32602);
    expect((await rpc('Nope', {})).body.error.code).toBe(-32601);
    expect((await send('echo', { 'A2A-Version': '0.3' })).body.error.code).toBe(-32009);
  });

  it('answers a failed task with HTTP 500, so it is not settled, and hides the cause', async () => {
    handler.mockRejectedValue(new Error('secret detail'));
    const { status, body } = await send('echo', { 'x-paid': '1' });
    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain('secret detail');
  });

  it('refuses to expose a value-moving task type', () => {
    const { handler: _unused, ...base } = skill({}) as { handler: unknown } & A2ASkill;
    expect(() =>
      createA2ARouter(
        { run },
        {
          name: 'x',
          description: 'x',
          version: '1',
          publicUrl: url,
          skills: [{ ...base, taskType: 'stellar_payment' } as A2ASkill],
        }
      )
    ).toThrow(/value-moving/);
  });
});

describe('client', () => {
  const fetchPaid = vi.fn();
  const call = (skillId = 'echo') =>
    callA2AAgent({ fetchPaid }, url, { skillId, parts: [{ text: 'hi' }], maxPrice: '0.02' });

  beforeEach(() => {
    fetchPaid.mockReset().mockImplementation(async (endpoint: string, init: RequestInit) => ({
      response: await fetch(endpoint, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), 'x-paid': '1' },
      }),
    }));
  });

  it('completes a paid task within maxPrice', async () => {
    const result = await call();
    expect(result.untrusted).toBe(true);
    expect(result.task.artifacts?.[0]?.parts).toEqual([{ text: 'hello' }]);
    expect(fetchPaid).toHaveBeenCalledWith(`${url}/a2a`, expect.anything(), { maxAmount: '0.02' });
  });

  it('does not call out while paused or for an unknown skill', async () => {
    await expect(call('nope')).rejects.toThrow(/does not offer/);
    paused = true;
    await expect(call()).rejects.toThrow(/paused/);
    expect(fetchPaid).not.toHaveBeenCalled();
  });

  it('refuses a card that points to another origin', async () => {
    const card = await fetchAgentCard(url);
    card.supportedInterfaces[0]!.url = 'https://elsewhere.example/a2a';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new globalThis.Response(JSON.stringify(card)));
    await expect(call()).rejects.toThrow(/different origin/);
    expect(fetchPaid).not.toHaveBeenCalled();
  });
});
