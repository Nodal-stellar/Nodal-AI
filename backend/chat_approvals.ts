/**
 * backend/chat_approvals.ts
 *
 * Approve or deny held payments from chat: Telegram, Slack and Discord.
 *
 * The existing alert notifiers (backend/alerts.ts) are one-way. This module
 * adds interactive approval requests: when a payment is held, each configured
 * channel receives a message with amount, asset, destination and memo plus
 * Approve / Deny buttons. Pressing a button calls back into the agent's own
 * `approve()` / `deny()`, which already guarantee a task executes at most
 * once and write the `approval_decided` audit entry with the decider's name.
 *
 * Security model:
 *   - Every button carries an HMAC-signed token binding the approval id to the
 *     decision (CHAT_APPROVAL_SIGNING_SECRET). A forged or tampered callback
 *     is rejected before the agent is touched.
 *   - Telegram: only allow-listed chat ids (TELEGRAM_ALLOWED_CHAT_IDS) are
 *     honoured — callbacks from any other chat are ignored. The webhook must
 *     also present TELEGRAM_WEBHOOK_SECRET in X-Telegram-Bot-Api-Secret-Token.
 *   - Slack: requests are verified with the v0 signing-secret scheme and a
 *     5-minute replay window.
 *   - Discord: requests are verified with the application's Ed25519 key.
 *   - Slack / Discord users must be mapped to named approvers (#954) via
 *     SLACK_APPROVERS / DISCORD_APPROVERS ("<platform user id>:<name>,...");
 *     anyone else gets a "not an approver" reply and nothing is decided.
 *
 * Every handler returns its HTTP response immediately and does the decision
 * (which may submit a transaction) in `followUp`, so the platforms' 3-second
 * response deadlines are met; Slack / Discord are updated afterwards through
 * their response URLs.
 */

import * as crypto from 'crypto';
import axios from 'axios';
import { config } from './config';
import { createLogger } from './utils/logger';
import type { PendingApproval } from './persistence';

const log = createLogger('chat-approvals');

const HTTP_TIMEOUT_MS = 5_000;
const SLACK_MAX_SKEW_S = 5 * 60;
const SIG_CHARS = 16;

// ─── Shared types ─────────────────────────────────────────────────────────────

export type Decision = 'approve' | 'deny';

/** The subset of PayFiAgent the chat handlers need — keeps them testable. */
export interface ApprovalDecider {
  approve(
    id: string,
    approver: string | null
  ): Promise<{
    approval: PendingApproval & { votes?: string[] };
    result?: { success: boolean; error?: string | undefined } | undefined;
  } | null>;
  deny(id: string, approver: string | null): PendingApproval | null;
}

/** Minimal HTTP client so tests can swap in a mock bot API. */
export interface ChatHttpClient {
  request(
    method: 'POST' | 'PATCH',
    url: string,
    body: unknown,
    headers?: Record<string, string>
  ): Promise<unknown>;
}

export const axiosHttpClient: ChatHttpClient = {
  async request(method, url, body, headers = {}) {
    const res = await axios.request({
      method,
      url,
      data: body,
      headers: { 'Content-Type': 'application/json', ...headers },
      timeout: HTTP_TIMEOUT_MS,
    });
    return res.data;
  },
};

/** What an HTTP route should answer, plus background work to await in tests. */
export interface ChatHandlerResponse {
  status: number;
  body: string;
  contentType?: string;
  followUp?: Promise<void>;
}

/** A destination that can post interactive approval requests. */
export interface ApprovalChannel {
  readonly name: string;
  sendApprovalRequest(approval: PendingApproval): Promise<void>;
}

type Headers = Record<string, string | string[] | undefined>;

function header(headers: Headers, name: string): string | undefined {
  const v = headers[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Parse "id:name,id:name" into a Map. Blank / malformed entries are skipped. */
export function parseApproverMap(raw: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const entry of (raw ?? '').split(',')) {
    const idx = entry.indexOf(':');
    if (idx <= 0) continue;
    const id = entry.slice(0, idx).trim();
    const name = entry.slice(idx + 1).trim();
    if (id && name) map.set(id, name);
  }
  return map;
}

function parseList(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

// ─── Signed callback tokens ───────────────────────────────────────────────────

/**
 * Build a compact signed token `<a|d>:<approvalId>:<sig>`. Short enough for
 * Telegram's 64-byte callback_data limit with a UUID approval id.
 */
export function signDecision(approvalId: string, decision: Decision, secret: string): string {
  const d = decision === 'approve' ? 'a' : 'd';
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${d}:${approvalId}`)
    .digest('base64url')
    .slice(0, SIG_CHARS);
  return `${d}:${approvalId}:${sig}`;
}

/** Verify a token from {@link signDecision}; null when malformed or forged. */
export function verifyDecision(
  token: string,
  secret: string
): { approvalId: string; decision: Decision } | null {
  const first = token.indexOf(':');
  const last = token.lastIndexOf(':');
  if (first !== 1 || last <= first + 1) return null;
  const d = token.slice(0, 1);
  if (d !== 'a' && d !== 'd') return null;
  const approvalId = token.slice(first + 1, last);
  const decision: Decision = d === 'a' ? 'approve' : 'deny';
  if (!safeEqual(signDecision(approvalId, decision, secret), token)) return null;
  return { approvalId, decision };
}

// ─── Message formatting ───────────────────────────────────────────────────────

export interface ApprovalSummary {
  taskType: string;
  amount: string;
  asset: string;
  destination: string;
  memo: string;
  expiresAt: string;
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v : undefined;
}

/** Pull the human-relevant fields out of a held task's payload. */
export function summarizeApproval(approval: PendingApproval): ApprovalSummary {
  const p = (approval.payload ?? {}) as Record<string, unknown>;
  const code = str(p.assetCode);
  const issuer = str(p.assetIssuer);
  // No asset fields means a native payment.
  const asset = str(p.asset) ?? (code ? (issuer ? `${code}:${issuer}` : code) : 'XLM');
  return {
    taskType: approval.taskType,
    amount: approval.amount,
    asset,
    destination: str(p.destination) ?? str(p.payTo) ?? str(p.url) ?? '—',
    memo: str(p.memo) ?? '—',
    expiresAt: new Date(approval.expiresAt).toISOString(),
  };
}

function formatRequestText(approval: PendingApproval): string {
  const s = summarizeApproval(approval);
  return [
    `Payment awaiting approval (${s.taskType})`,
    `Amount: ${s.amount} ${s.asset}`,
    `Destination: ${s.destination}`,
    `Memo: ${s.memo}`,
    `Expires: ${s.expiresAt}`,
    `Approval id: ${approval.id}`,
  ].join('\n');
}

// ─── Decision execution (shared) ──────────────────────────────────────────────

export type DecisionOutcome =
  | 'invalid'
  | 'busy'
  | 'not_found'
  | 'executed'
  | 'failed'
  | 'vote_recorded'
  | 'denied'
  | 'already_decided'
  | 'error';

export interface DecisionResult {
  outcome: DecisionOutcome;
  text: string;
}

/**
 * Verifies a signed token and applies it through the decider. Concurrent
 * presses of the same approval (double taps, platform retries) are collapsed:
 * only one call reaches the agent at a time, and the agent's own state machine
 * makes any later call a no-op.
 */
export class DecisionExecutor {
  private readonly inFlight = new Set<string>();

  constructor(
    private readonly decider: ApprovalDecider,
    private readonly secret: string
  ) {}

  async apply(token: string, approver: string): Promise<DecisionResult> {
    const parsed = verifyDecision(token, this.secret);
    if (!parsed) return { outcome: 'invalid', text: 'Invalid or tampered approval button.' };
    const { approvalId, decision } = parsed;
    if (this.inFlight.has(approvalId)) {
      return { outcome: 'busy', text: 'This approval is already being processed.' };
    }
    this.inFlight.add(approvalId);
    try {
      if (decision === 'deny') {
        const approval = this.decider.deny(approvalId, approver);
        if (!approval) return { outcome: 'not_found', text: `Approval ${approvalId} not found.` };
        if (approval.status === 'denied' && approval.decidedBy === approver) {
          return { outcome: 'denied', text: `Denied by ${approver}.` };
        }
        return {
          outcome: 'already_decided',
          text: `Approval is already ${approval.status}${approval.decidedBy ? ` (by ${approval.decidedBy})` : ''}.`,
        };
      }

      const outcome = await this.decider.approve(approvalId, approver);
      if (!outcome) return { outcome: 'not_found', text: `Approval ${approvalId} not found.` };
      if (outcome.result) {
        return outcome.result.success
          ? { outcome: 'executed', text: `Approved by ${approver} — payment executed.` }
          : {
              outcome: 'failed',
              text: `Approved by ${approver}, but execution failed: ${outcome.result.error ?? 'unknown error'}`,
            };
      }
      const { approval } = outcome;
      if (approval.status === 'pending_approval') {
        const votes = approval.votes ?? [];
        return {
          outcome: 'vote_recorded',
          text: `Vote recorded for ${approver} (${votes.length} so far: ${votes.join(', ')}). More approvers required.`,
        };
      }
      return {
        outcome: 'already_decided',
        text: `Approval is already ${approval.status}${approval.decidedBy ? ` (by ${approval.decidedBy})` : ''}.`,
      };
    } catch (err) {
      log.error({ approvalId, error: String(err) }, 'Chat approval decision failed');
      return { outcome: 'error', text: 'Could not process the decision — see agent logs.' };
    } finally {
      this.inFlight.delete(approvalId);
    }
  }
}

/** True when the message should stay interactive (buttons kept). */
function keepButtons(outcome: DecisionOutcome): boolean {
  return outcome === 'vote_recorded' || outcome === 'busy' || outcome === 'error';
}

// ─── Telegram ─────────────────────────────────────────────────────────────────

export interface TelegramOptions {
  botToken: string;
  allowedChatIds: Iterable<string>;
  signingSecret: string;
  /** Required value of X-Telegram-Bot-Api-Secret-Token on webhook calls. */
  webhookSecret?: string | undefined;
  /** Optional Telegram user id → named approver. When set, others are ignored. */
  approvers?: Map<string, string> | undefined;
  http?: ChatHttpClient;
  apiBase?: string;
}

interface TelegramUpdate {
  callback_query?: {
    id: string;
    data?: string;
    from?: { id: number | string; username?: string };
    message?: { message_id: number; chat: { id: number | string }; text?: string };
  };
}

export class TelegramApprovalBot implements ApprovalChannel {
  readonly name = 'telegram';
  private readonly allowed: Set<string>;
  private readonly http: ChatHttpClient;
  private readonly apiBase: string;

  constructor(private readonly opts: TelegramOptions) {
    this.allowed = new Set([...opts.allowedChatIds].map(String));
    this.http = opts.http ?? axiosHttpClient;
    this.apiBase = opts.apiBase ?? 'https://api.telegram.org';
  }

  private call(method: string, body: unknown): Promise<unknown> {
    return this.http.request('POST', `${this.apiBase}/bot${this.opts.botToken}/${method}`, body);
  }

  async sendApprovalRequest(approval: PendingApproval): Promise<void> {
    const reply_markup = {
      inline_keyboard: [
        [
          { text: '✅ Approve', callback_data: signDecision(approval.id, 'approve', this.opts.signingSecret) },
          { text: '❌ Deny', callback_data: signDecision(approval.id, 'deny', this.opts.signingSecret) },
        ],
      ],
    };
    const text = formatRequestText(approval);
    await Promise.all(
      [...this.allowed].map((chat_id) => this.call('sendMessage', { chat_id, text, reply_markup }))
    );
  }

  /** Handle a Telegram webhook update (POST from Telegram). */
  handleUpdate(rawBody: string, headers: Headers, executor: DecisionExecutor): ChatHandlerResponse {
    const ok: ChatHandlerResponse = { status: 200, body: '{}', contentType: 'application/json' };
    if (this.opts.webhookSecret) {
      const presented = header(headers, 'x-telegram-bot-api-secret-token') ?? '';
      if (!safeEqual(presented, this.opts.webhookSecret)) {
        return { status: 401, body: '{"error":"Unauthorized"}', contentType: 'application/json' };
      }
    }
    let update: TelegramUpdate;
    try {
      update = JSON.parse(rawBody) as TelegramUpdate;
    } catch {
      return { status: 400, body: '{"error":"Invalid JSON"}', contentType: 'application/json' };
    }
    const cq = update.callback_query;
    if (!cq?.data || !cq.message) return ok;

    const chatId = String(cq.message.chat.id);
    if (!this.allowed.has(chatId)) {
      log.warn({ chatId }, 'Ignoring Telegram callback from a chat that is not allow-listed');
      return ok;
    }
    const userId = cq.from ? String(cq.from.id) : chatId;
    let approver: string;
    if (this.opts.approvers && this.opts.approvers.size > 0) {
      const named = this.opts.approvers.get(userId);
      if (!named) {
        log.warn({ chatId, userId }, 'Ignoring Telegram callback from an unmapped user');
        return {
          ...ok,
          followUp: this.call('answerCallbackQuery', {
            callback_query_id: cq.id,
            text: 'You are not a configured approver.',
            show_alert: true,
          }).then(() => undefined, () => undefined),
        };
      }
      approver = named;
    } else {
      approver = `telegram:${userId}`;
    }

    const message = cq.message;
    const data = cq.data;
    const followUp = (async () => {
      const result = await executor.apply(data, approver);
      await this.call('answerCallbackQuery', { callback_query_id: cq.id, text: result.text }).catch(
        (err: unknown) => log.warn({ error: String(err) }, 'answerCallbackQuery failed')
      );
      if (result.outcome !== 'invalid' && !keepButtons(result.outcome)) {
        await this.call('editMessageText', {
          chat_id: message.chat.id,
          message_id: message.message_id,
          text: `${message.text ?? ''}\n\n${result.text}`.trim(),
        }).catch((err: unknown) => log.warn({ error: String(err) }, 'editMessageText failed'));
      }
    })();
    return { ...ok, followUp };
  }
}

// ─── Slack ────────────────────────────────────────────────────────────────────

export interface SlackOptions {
  botToken: string;
  signingSecret: string;
  channel: string;
  /** Slack user id → named approver. */
  approvers: Map<string, string>;
  callbackSecret: string;
  http?: ChatHttpClient;
  now?: () => number;
}

/** Compute the `X-Slack-Signature` value for a request body. */
export function slackSignature(signingSecret: string, timestamp: string, rawBody: string): string {
  return `v0=${crypto.createHmac('sha256', signingSecret).update(`v0:${timestamp}:${rawBody}`).digest('hex')}`;
}

export class SlackApprovalApp implements ApprovalChannel {
  readonly name = 'slack';
  private readonly http: ChatHttpClient;

  constructor(private readonly opts: SlackOptions) {
    this.http = opts.http ?? axiosHttpClient;
  }

  async sendApprovalRequest(approval: PendingApproval): Promise<void> {
    const text = formatRequestText(approval);
    const res = (await this.http.request(
      'POST',
      'https://slack.com/api/chat.postMessage',
      {
        channel: this.opts.channel,
        text,
        blocks: [
          { type: 'section', text: { type: 'mrkdwn', text: '```' + text + '```' } },
          {
            type: 'actions',
            block_id: 'nodal_approval',
            elements: [
              {
                type: 'button',
                action_id: 'nodal_approve',
                style: 'primary',
                text: { type: 'plain_text', text: 'Approve' },
                value: signDecision(approval.id, 'approve', this.opts.callbackSecret),
              },
              {
                type: 'button',
                action_id: 'nodal_deny',
                style: 'danger',
                text: { type: 'plain_text', text: 'Deny' },
                value: signDecision(approval.id, 'deny', this.opts.callbackSecret),
              },
            ],
          },
        ],
      },
      { Authorization: `Bearer ${this.opts.botToken}` }
    )) as { ok?: boolean; error?: string } | undefined;
    if (res && res.ok === false) throw new Error(`Slack chat.postMessage failed: ${res.error ?? 'unknown'}`);
  }

  verify(rawBody: string, headers: Headers): boolean {
    const ts = header(headers, 'x-slack-request-timestamp');
    const sig = header(headers, 'x-slack-signature');
    if (!ts || !sig || !/^\d+$/.test(ts)) return false;
    const nowS = Math.floor((this.opts.now?.() ?? Date.now()) / 1000);
    if (Math.abs(nowS - Number(ts)) > SLACK_MAX_SKEW_S) return false;
    return safeEqual(slackSignature(this.opts.signingSecret, ts, rawBody), sig);
  }

  /** Handle a Slack interactivity request (form-encoded `payload=`). */
  handleInteraction(rawBody: string, headers: Headers, executor: DecisionExecutor): ChatHandlerResponse {
    if (!this.verify(rawBody, headers)) {
      return { status: 401, body: '{"error":"Invalid signature"}', contentType: 'application/json' };
    }
    let payload: {
      type?: string;
      user?: { id?: string };
      actions?: Array<{ action_id?: string; value?: string }>;
      response_url?: string;
    };
    try {
      payload = JSON.parse(new URLSearchParams(rawBody).get('payload') ?? '');
    } catch {
      return { status: 400, body: '{"error":"Invalid payload"}', contentType: 'application/json' };
    }
    const action = payload.actions?.find((a) => a.action_id === 'nodal_approve' || a.action_id === 'nodal_deny');
    if (payload.type !== 'block_actions' || !action?.value) return { status: 200, body: '' };

    const approver = payload.user?.id ? this.opts.approvers.get(payload.user.id) : undefined;
    if (!approver) {
      log.warn({ userId: payload.user?.id }, 'Slack user is not a mapped approver');
      return {
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          response_type: 'ephemeral',
          replace_original: false,
          text: 'You are not a configured Nodal approver.',
        }),
      };
    }

    const responseUrl = payload.response_url;
    const value = action.value;
    const followUp = (async () => {
      const result = await executor.apply(value, approver);
      if (!responseUrl) return;
      const body = keepButtons(result.outcome) || result.outcome === 'invalid'
        ? { response_type: 'ephemeral', replace_original: false, text: result.text }
        : { replace_original: true, text: result.text };
      await this.http
        .request('POST', responseUrl, body)
        .catch((err: unknown) => log.warn({ error: String(err) }, 'Slack response_url update failed'));
    })();
    return { status: 200, body: '', followUp };
  }
}

// ─── Discord ──────────────────────────────────────────────────────────────────

export interface DiscordOptions {
  botToken: string;
  /** Application public key, hex (Developer Portal → General Information). */
  publicKey: string;
  channelId: string;
  /** Discord user id → named approver. */
  approvers: Map<string, string>;
  callbackSecret: string;
  http?: ChatHttpClient;
  apiBase?: string;
}

const DISCORD_EPHEMERAL = 64;

export class DiscordApprovalApp implements ApprovalChannel {
  readonly name = 'discord';
  private readonly http: ChatHttpClient;
  private readonly apiBase: string;
  private readonly key: crypto.KeyObject;

  constructor(private readonly opts: DiscordOptions) {
    this.http = opts.http ?? axiosHttpClient;
    this.apiBase = opts.apiBase ?? 'https://discord.com/api/v10';
    this.key = crypto.createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(opts.publicKey, 'hex').toString('base64url') },
      format: 'jwk',
    });
  }

  async sendApprovalRequest(approval: PendingApproval): Promise<void> {
    await this.http.request(
      'POST',
      `${this.apiBase}/channels/${this.opts.channelId}/messages`,
      {
        content: '```\n' + formatRequestText(approval) + '\n```',
        components: [
          {
            type: 1,
            components: [
              { type: 2, style: 3, label: 'Approve', custom_id: signDecision(approval.id, 'approve', this.opts.callbackSecret) },
              { type: 2, style: 4, label: 'Deny', custom_id: signDecision(approval.id, 'deny', this.opts.callbackSecret) },
            ],
          },
        ],
      },
      { Authorization: `Bot ${this.opts.botToken}` }
    );
  }

  verify(rawBody: string, headers: Headers): boolean {
    const sig = header(headers, 'x-signature-ed25519');
    const ts = header(headers, 'x-signature-timestamp');
    if (!sig || !ts || !/^[0-9a-f]+$/i.test(sig)) return false;
    try {
      return crypto.verify(null, Buffer.from(ts + rawBody), this.key, Buffer.from(sig, 'hex'));
    } catch {
      return false;
    }
  }

  /** Handle a Discord interactions-endpoint request. */
  handleInteraction(rawBody: string, headers: Headers, executor: DecisionExecutor): ChatHandlerResponse {
    const json = (status: number, body: unknown): ChatHandlerResponse => ({
      status,
      body: JSON.stringify(body),
      contentType: 'application/json',
    });
    if (!this.verify(rawBody, headers)) return json(401, { error: 'Invalid signature' });

    let interaction: {
      type?: number;
      application_id?: string;
      token?: string;
      data?: { custom_id?: string };
      member?: { user?: { id?: string } };
      user?: { id?: string };
    };
    try {
      interaction = JSON.parse(rawBody);
    } catch {
      return json(400, { error: 'Invalid JSON' });
    }

    if (interaction.type === 1) return json(200, { type: 1 }); // PING → PONG
    if (interaction.type !== 3 || !interaction.data?.custom_id) {
      return json(200, { type: 4, data: { content: 'Unsupported interaction.', flags: DISCORD_EPHEMERAL } });
    }

    const userId = interaction.member?.user?.id ?? interaction.user?.id;
    const approver = userId ? this.opts.approvers.get(userId) : undefined;
    if (!approver) {
      log.warn({ userId }, 'Discord user is not a mapped approver');
      return json(200, {
        type: 4,
        data: { content: 'You are not a configured Nodal approver.', flags: DISCORD_EPHEMERAL },
      });
    }

    const customId = interaction.data.custom_id;
    const { application_id: appId, token } = interaction;
    const followUp = (async () => {
      const result = await executor.apply(customId, approver);
      if (!appId || !token) return;
      const base = `${this.apiBase}/webhooks/${appId}/${token}`;
      const send = keepButtons(result.outcome) || result.outcome === 'invalid'
        ? this.http.request('POST', base, { content: result.text, flags: DISCORD_EPHEMERAL })
        : this.http.request('PATCH', `${base}/messages/@original`, {
            content: '```\n' + result.text + '\n```',
            components: [],
          });
      await send.catch((err: unknown) => log.warn({ error: String(err) }, 'Discord follow-up failed'));
    })();
    // DEFERRED_UPDATE_MESSAGE: acknowledge now, edit the message in followUp.
    return { ...json(200, { type: 6 }), followUp };
  }
}

// ─── Registry, env wiring and dispatch ────────────────────────────────────────

export interface ChatApprovalIntegrations {
  telegram?: TelegramApprovalBot;
  slack?: SlackApprovalApp;
  discord?: DiscordApprovalApp;
}

let envIntegrations: ChatApprovalIntegrations | undefined;
const extraChannels: ApprovalChannel[] = [];

/** Build the integrations configured through env vars (memoised). */
export function getChatApprovalIntegrations(): ChatApprovalIntegrations {
  if (envIntegrations) return envIntegrations;
  const c = config;
  const secret = c.CHAT_APPROVAL_SIGNING_SECRET;
  const out: ChatApprovalIntegrations = {};
  if (!secret) {
    if (c.TELEGRAM_BOT_TOKEN || c.SLACK_BOT_TOKEN || c.DISCORD_BOT_TOKEN) {
      log.warn('Chat approvals need CHAT_APPROVAL_SIGNING_SECRET — Telegram/Slack/Discord approvals disabled');
    }
    envIntegrations = out;
    return out;
  }
  if (c.TELEGRAM_BOT_TOKEN && c.TELEGRAM_ALLOWED_CHAT_IDS) {
    out.telegram = new TelegramApprovalBot({
      botToken: c.TELEGRAM_BOT_TOKEN,
      allowedChatIds: parseList(c.TELEGRAM_ALLOWED_CHAT_IDS),
      signingSecret: secret,
      webhookSecret: c.TELEGRAM_WEBHOOK_SECRET,
      approvers: parseApproverMap(c.TELEGRAM_APPROVERS),
    });
  }
  if (c.SLACK_BOT_TOKEN && c.SLACK_SIGNING_SECRET && c.SLACK_APPROVAL_CHANNEL) {
    out.slack = new SlackApprovalApp({
      botToken: c.SLACK_BOT_TOKEN,
      signingSecret: c.SLACK_SIGNING_SECRET,
      channel: c.SLACK_APPROVAL_CHANNEL,
      approvers: parseApproverMap(c.SLACK_APPROVERS),
      callbackSecret: secret,
    });
  }
  if (c.DISCORD_BOT_TOKEN && c.DISCORD_PUBLIC_KEY && c.DISCORD_APPROVAL_CHANNEL_ID) {
    out.discord = new DiscordApprovalApp({
      botToken: c.DISCORD_BOT_TOKEN,
      publicKey: c.DISCORD_PUBLIC_KEY,
      channelId: c.DISCORD_APPROVAL_CHANNEL_ID,
      approvers: parseApproverMap(c.DISCORD_APPROVERS),
      callbackSecret: secret,
    });
  }
  envIntegrations = out;
  return out;
}

/** Add a custom approval channel (in addition to env-configured ones). */
export function registerApprovalChannel(channel: ApprovalChannel): void {
  extraChannels.push(channel);
}

/** Test helper: drop registered channels and env memo. */
export function resetApprovalChannels(integrations?: ChatApprovalIntegrations): void {
  extraChannels.length = 0;
  envIntegrations = integrations;
}

/**
 * Post an interactive approval request to every configured channel.
 * Fire-and-forget: failures are logged and never affect the held task.
 */
export async function notifyApprovalChannels(approval: PendingApproval): Promise<void> {
  const env = getChatApprovalIntegrations();
  const channels: ApprovalChannel[] = [
    ...[env.telegram, env.slack, env.discord].filter((c): c is NonNullable<typeof c> => c !== undefined),
    ...extraChannels,
  ];
  const results = await Promise.allSettled(channels.map((c) => c.sendApprovalRequest(approval)));
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      log.error({ channel: channels[i]?.name, approvalId: approval.id, error: String(r.reason) }, 'Approval request delivery failed');
    }
  });
}
