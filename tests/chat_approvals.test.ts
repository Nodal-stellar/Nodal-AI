/**
 * tests/chat_approvals.test.ts
 *
 * Approve/Deny held payments from Telegram, Slack and Discord:
 *   - a Telegram callback executes the approval exactly once (mock bot API),
 *   - callbacks from chats that are not allow-listed are ignored,
 *   - Slack / Discord requests are verified with signed fixtures and the
 *     mapped approver's name reaches the agent (and so the audit log),
 *   - forged buttons and bad signatures never reach the agent.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as crypto from 'crypto';

vi.mock('../backend/config', () => ({ config: {} }));

import {
  DecisionExecutor,
  DiscordApprovalApp,
  SlackApprovalApp,
  TelegramApprovalBot,
  notifyApprovalChannels,
  parseApproverMap,
  resetApprovalChannels,
  signDecision,
  slackSignature,
  summarizeApproval,
  verifyDecision,
  type ApprovalDecider,
  type ChatHttpClient,
} from '../backend/chat_approvals';
import type { PendingApproval } from '../backend/persistence';

const SECRET = 'test-signing-secret-0123456789abcdef';
const APPROVAL_ID = '6f1c2a5e-8b3d-4c1e-9f7a-2d4b6c8e0a12';

function makeApproval(overrides: Partial<PendingApproval> = {}): PendingApproval {
  return {
    id: APPROVAL_ID,
    taskType: 'payment',
    payload: { destination: 'GDEST', amount: '250', assetCode: 'USDC', assetIssuer: 'GISSUER', memo: 'invoice-42' },
    amount: '250',
    correlationId: null,
    status: 'pending_approval',
    createdAt: 0,
    expiresAt: Date.now() + 60_000,
    decidedAt: null,
    decidedBy: null,
    ...overrides,
  };
}

/**
 * Fake agent with the same once-only semantics as PayFiAgent.approve():
 * only the call that moves the approval out of pending executes the task.
 */
function makeDecider() {
  let approval = makeApproval();
  const executions: string[] = [];
  const decider: ApprovalDecider & { executions: string[] } = {
    executions,
    approve: vi.fn(async (id: string, approver: string | null) => {
      if (id !== approval.id) return null;
      if (approval.status !== 'pending_approval') return { approval };
      approval = { ...approval, status: 'approved', decidedBy: approver, decidedAt: Date.now() };
      await new Promise((r) => setTimeout(r, 5)); // transaction submission
      executions.push(approver ?? 'admin');
      return { approval, result: { success: true } };
    }),
    deny: vi.fn((id: string, approver: string | null) => {
      if (id !== approval.id) return null;
      if (approval.status === 'pending_approval') {
        approval = { ...approval, status: 'denied', decidedBy: approver, decidedAt: Date.now() };
      }
      return approval;
    }),
  };
  return decider;
}

function mockHttp() {
  const calls: Array<{ method: string; url: string; body: unknown; headers?: Record<string, string> }> = [];
  const http: ChatHttpClient & { calls: typeof calls } = {
    calls,
    request: vi.fn(async (method: string, url: string, body: unknown, headers?: Record<string, string>) => {
      calls.push({ method, url, body, ...(headers ? { headers } : {}) });
      return { ok: true };
    }),
  };
  return http;
}

beforeEach(() => {
  resetApprovalChannels({});
});

// ─── Signed tokens ────────────────────────────────────────────────────────────

describe('signed decision tokens', () => {
  it('round-trips and fits Telegram callback_data (64 bytes)', () => {
    const token = signDecision(APPROVAL_ID, 'approve', SECRET);
    expect(Buffer.byteLength(token)).toBeLessThanOrEqual(64);
    expect(verifyDecision(token, SECRET)).toEqual({ approvalId: APPROVAL_ID, decision: 'approve' });
  });

  it('rejects tampering, swapped decisions and the wrong secret', () => {
    const token = signDecision(APPROVAL_ID, 'deny', SECRET);
    expect(verifyDecision('a' + token.slice(1), SECRET)).toBeNull();
    expect(verifyDecision(token.replace(APPROVAL_ID, 'other-id'), SECRET)).toBeNull();
    expect(verifyDecision(token, 'another-secret-another-secret-xx')).toBeNull();
    expect(verifyDecision('garbage', SECRET)).toBeNull();
  });
});

describe('helpers', () => {
  it('summarizes amount, asset, destination and memo', () => {
    expect(summarizeApproval(makeApproval())).toMatchObject({
      amount: '250',
      asset: 'USDC:GISSUER',
      destination: 'GDEST',
      memo: 'invoice-42',
    });
    expect(summarizeApproval(makeApproval({ payload: { destination: 'G1' } })).asset).toBe('XLM');
  });

  it('parses approver maps', () => {
    expect([...parseApproverMap('U1:alice, U2:bob,bad,:x')]).toEqual([
      ['U1', 'alice'],
      ['U2', 'bob'],
    ]);
  });
});

// ─── Telegram ─────────────────────────────────────────────────────────────────

describe('Telegram approvals (mock bot API)', () => {
  const CHAT = '1001';

  function setup(extra: Partial<ConstructorParameters<typeof TelegramApprovalBot>[0]> = {}) {
    const http = mockHttp();
    const bot = new TelegramApprovalBot({
      botToken: 'BOT',
      allowedChatIds: [CHAT],
      signingSecret: SECRET,
      webhookSecret: 'hook-secret',
      http,
      apiBase: 'https://tg.test',
      ...extra,
    });
    const decider = makeDecider();
    const executor = new DecisionExecutor(decider, SECRET);
    return { http, bot, decider, executor };
  }

  function callbackUpdate(data: string, chatId: string = CHAT, fromId = 42): string {
    return JSON.stringify({
      update_id: 1,
      callback_query: {
        id: 'cbq-1',
        data,
        from: { id: fromId, username: 'op' },
        message: { message_id: 7, chat: { id: Number(chatId) }, text: 'Payment awaiting approval' },
      },
    });
  }
  const headers = { 'x-telegram-bot-api-secret-token': 'hook-secret' };

  it('sends amount, asset, destination, memo and signed buttons to every allowed chat', async () => {
    const { http, bot } = setup();
    resetApprovalChannels({ telegram: bot });
    await notifyApprovalChannels(makeApproval());

    expect(http.calls).toHaveLength(1);
    const call = http.calls[0]!;
    expect(call.url).toBe('https://tg.test/botBOT/sendMessage');
    const body = call.body as {
      chat_id: string;
      text: string;
      reply_markup: { inline_keyboard: Array<Array<{ callback_data: string }>> };
    };
    expect(body.chat_id).toBe(CHAT);
    expect(body.text).toContain('250 USDC:GISSUER');
    expect(body.text).toContain('GDEST');
    expect(body.text).toContain('invoice-42');
    const [approve, deny] = body.reply_markup.inline_keyboard[0]!;
    expect(verifyDecision(approve!.callback_data, SECRET)?.decision).toBe('approve');
    expect(verifyDecision(deny!.callback_data, SECRET)?.decision).toBe('deny');
  });

  it('approves exactly once even when the button is pressed twice concurrently and again later', async () => {
    const { http, bot, decider, executor } = setup();
    const token = signDecision(APPROVAL_ID, 'approve', SECRET);

    const a = bot.handleUpdate(callbackUpdate(token), headers, executor);
    const b = bot.handleUpdate(callbackUpdate(token), headers, executor);
    expect(a.status).toBe(200);
    await Promise.all([a.followUp, b.followUp]);
    const c = bot.handleUpdate(callbackUpdate(token), headers, executor);
    await c.followUp;

    expect(decider.executions).toEqual(['telegram:42']);
    expect(decider.approve).toHaveBeenCalledTimes(2); // second concurrent press never reached it
    const answers = http.calls.filter((x) => x.url.endsWith('/answerCallbackQuery'));
    expect(answers).toHaveLength(3);
    expect(http.calls.some((x) => x.url.endsWith('/editMessageText'))).toBe(true);
  });

  it('denies and records the decider', async () => {
    const { bot, decider, executor } = setup({ approvers: new Map([['42', 'alice']]) });
    const res = bot.handleUpdate(callbackUpdate(signDecision(APPROVAL_ID, 'deny', SECRET)), headers, executor);
    await res.followUp;
    expect(decider.deny).toHaveBeenCalledWith(APPROVAL_ID, 'alice');
    expect(decider.executions).toEqual([]);
  });

  it('ignores callbacks from chat ids that are not allow-listed', async () => {
    const { http, bot, decider, executor } = setup();
    const res = bot.handleUpdate(
      callbackUpdate(signDecision(APPROVAL_ID, 'approve', SECRET), '999'),
      headers,
      executor
    );
    expect(res.status).toBe(200);
    expect(res.followUp).toBeUndefined();
    expect(decider.approve).not.toHaveBeenCalled();
    expect(http.calls).toHaveLength(0);
  });

  it('ignores users missing from TELEGRAM_APPROVERS when it is set', async () => {
    const { bot, decider, executor } = setup({ approvers: new Map([['7', 'bob']]) });
    const res = bot.handleUpdate(callbackUpdate(signDecision(APPROVAL_ID, 'approve', SECRET)), headers, executor);
    await res.followUp;
    expect(decider.approve).not.toHaveBeenCalled();
  });

  it('rejects a webhook call without the secret header', () => {
    const { bot, decider, executor } = setup();
    const res = bot.handleUpdate(callbackUpdate(signDecision(APPROVAL_ID, 'approve', SECRET)), {}, executor);
    expect(res.status).toBe(401);
    expect(decider.approve).not.toHaveBeenCalled();
  });

  it('never reaches the agent with a forged button', async () => {
    const { bot, decider, executor } = setup();
    const res = bot.handleUpdate(callbackUpdate(`a:${APPROVAL_ID}:AAAAAAAAAAAAAAAA`), headers, executor);
    await res.followUp;
    expect(decider.approve).not.toHaveBeenCalled();
  });
});

// ─── Slack ────────────────────────────────────────────────────────────────────

describe('Slack approvals (signed fixtures)', () => {
  const SIGNING = 'slack-signing-secret';
  const NOW = 1_700_000_000_000;

  function setup() {
    const http = mockHttp();
    const app = new SlackApprovalApp({
      botToken: 'xoxb-test',
      signingSecret: SIGNING,
      channel: 'C1',
      approvers: new Map([['U_ALICE', 'alice']]),
      callbackSecret: SECRET,
      http,
      now: () => NOW,
    });
    const decider = makeDecider();
    return { http, app, decider, executor: new DecisionExecutor(decider, SECRET) };
  }

  function signedRequest(userId: string, actionId: string, value: string, signingSecret = SIGNING) {
    const payload = {
      type: 'block_actions',
      user: { id: userId },
      actions: [{ action_id: actionId, value }],
      response_url: 'https://hooks.slack.test/actions/1',
    };
    const body = `payload=${encodeURIComponent(JSON.stringify(payload))}`;
    const ts = String(Math.floor(NOW / 1000));
    return {
      body,
      headers: {
        'x-slack-request-timestamp': ts,
        'x-slack-signature': slackSignature(signingSecret, ts, body),
      },
    };
  }

  it('posts an interactive message with signed buttons', async () => {
    const { http, app } = setup();
    await app.sendApprovalRequest(makeApproval());
    const call = http.calls[0]!;
    expect(call.url).toBe('https://slack.com/api/chat.postMessage');
    expect(call.headers?.Authorization).toBe('Bearer xoxb-test');
    expect(JSON.stringify(call.body)).toContain('nodal_approve');
  });

  it('approves as the mapped approver and updates the message', async () => {
    const { http, app, decider, executor } = setup();
    const req = signedRequest('U_ALICE', 'nodal_approve', signDecision(APPROVAL_ID, 'approve', SECRET));
    const res = app.handleInteraction(req.body, req.headers, executor);
    expect(res.status).toBe(200);
    await res.followUp;
    expect(decider.approve).toHaveBeenCalledWith(APPROVAL_ID, 'alice');
    expect(decider.executions).toEqual(['alice']);
    expect(http.calls[0]).toMatchObject({
      url: 'https://hooks.slack.test/actions/1',
      body: { replace_original: true },
    });
  });

  it('denies as the mapped approver', async () => {
    const { app, decider, executor } = setup();
    const req = signedRequest('U_ALICE', 'nodal_deny', signDecision(APPROVAL_ID, 'deny', SECRET));
    await app.handleInteraction(req.body, req.headers, executor).followUp;
    expect(decider.deny).toHaveBeenCalledWith(APPROVAL_ID, 'alice');
  });

  it('rejects a bad signature and a stale timestamp', () => {
    const { app, decider, executor } = setup();
    const forged = signedRequest('U_ALICE', 'nodal_approve', signDecision(APPROVAL_ID, 'approve', SECRET), 'wrong');
    expect(app.handleInteraction(forged.body, forged.headers, executor).status).toBe(401);

    const stale = signedRequest('U_ALICE', 'nodal_approve', signDecision(APPROVAL_ID, 'approve', SECRET));
    const oldTs = String(Math.floor(NOW / 1000) - 3600);
    const staleHeaders = {
      'x-slack-request-timestamp': oldTs,
      'x-slack-signature': slackSignature(SIGNING, oldTs, stale.body),
    };
    expect(app.handleInteraction(stale.body, staleHeaders, executor).status).toBe(401);
    expect(decider.approve).not.toHaveBeenCalled();
  });

  it('refuses users who are not mapped approvers', () => {
    const { app, decider, executor } = setup();
    const req = signedRequest('U_MALLORY', 'nodal_approve', signDecision(APPROVAL_ID, 'approve', SECRET));
    const res = app.handleInteraction(req.body, req.headers, executor);
    expect(res.status).toBe(200);
    expect(res.body).toContain('not a configured Nodal approver');
    expect(res.followUp).toBeUndefined();
    expect(decider.approve).not.toHaveBeenCalled();
  });
});

// ─── Discord ──────────────────────────────────────────────────────────────────

describe('Discord approvals (signed fixtures)', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const publicKeyHex = Buffer.from(publicKey.export({ format: 'jwk' }).x!, 'base64url').toString('hex');

  function setup() {
    const http = mockHttp();
    const app = new DiscordApprovalApp({
      botToken: 'BOT',
      publicKey: publicKeyHex,
      channelId: 'CH1',
      approvers: new Map([['111', 'bob']]),
      callbackSecret: SECRET,
      http,
      apiBase: 'https://discord.test/api',
    });
    const decider = makeDecider();
    return { http, app, decider, executor: new DecisionExecutor(decider, SECRET) };
  }

  function signed(interaction: unknown, key: crypto.KeyObject = privateKey) {
    const body = JSON.stringify(interaction);
    const ts = '1700000000';
    const sig = crypto.sign(null, Buffer.from(ts + body), key).toString('hex');
    return { body, headers: { 'x-signature-ed25519': sig, 'x-signature-timestamp': ts } };
  }

  const press = (userId: string, customId: string) => ({
    type: 3,
    application_id: 'APP',
    token: 'itoken',
    data: { custom_id: customId },
    member: { user: { id: userId } },
  });

  it('answers PING with PONG', () => {
    const { app, executor } = setup();
    const req = signed({ type: 1 });
    const res = app.handleInteraction(req.body, req.headers, executor);
    expect(JSON.parse(res.body)).toEqual({ type: 1 });
  });

  it('posts a message with Approve/Deny components', async () => {
    const { http, app } = setup();
    await app.sendApprovalRequest(makeApproval());
    expect(http.calls[0]!.url).toBe('https://discord.test/api/channels/CH1/messages');
    expect(http.calls[0]!.headers?.Authorization).toBe('Bot BOT');
  });

  it('approves as the mapped approver and edits the original message', async () => {
    const { http, app, decider, executor } = setup();
    const req = signed(press('111', signDecision(APPROVAL_ID, 'approve', SECRET)));
    const res = app.handleInteraction(req.body, req.headers, executor);
    expect(JSON.parse(res.body)).toEqual({ type: 6 });
    await res.followUp;
    expect(decider.approve).toHaveBeenCalledWith(APPROVAL_ID, 'bob');
    expect(decider.executions).toEqual(['bob']);
    expect(http.calls[0]).toMatchObject({
      method: 'PATCH',
      url: 'https://discord.test/api/webhooks/APP/itoken/messages/@original',
      body: { components: [] },
    });
  });

  it('denies as the mapped approver', async () => {
    const { app, decider, executor } = setup();
    const req = signed(press('111', signDecision(APPROVAL_ID, 'deny', SECRET)));
    await app.handleInteraction(req.body, req.headers, executor).followUp;
    expect(decider.deny).toHaveBeenCalledWith(APPROVAL_ID, 'bob');
  });

  it('rejects a request signed with another key', () => {
    const { app, decider, executor } = setup();
    const other = crypto.generateKeyPairSync('ed25519').privateKey;
    const req = signed(press('111', signDecision(APPROVAL_ID, 'approve', SECRET)), other);
    expect(app.handleInteraction(req.body, req.headers, executor).status).toBe(401);
    expect(decider.approve).not.toHaveBeenCalled();
  });

  it('refuses users who are not mapped approvers', () => {
    const { app, decider, executor } = setup();
    const req = signed(press('999', signDecision(APPROVAL_ID, 'approve', SECRET)));
    const res = app.handleInteraction(req.body, req.headers, executor);
    expect(JSON.parse(res.body)).toMatchObject({ type: 4, data: { flags: 64 } });
    expect(decider.approve).not.toHaveBeenCalled();
  });
});
