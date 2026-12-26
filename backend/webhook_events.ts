/**
 * backend/webhook_events.ts
 *
 * Typed webhook events and a one-call receiver helper.
 *
 * The shapes match the JSON Schemas in docs/schemas/webhook/ (which are the
 * published contract) and what backend/webhook.ts sends. This module imports
 * nothing from the agent, so an integrator can copy or import it on its own.
 *
 * ```ts
 * import { verifyAndParse } from "nodal-ai/webhook_events";
 *
 * app.post("/nodal", express.raw({ type: "application/json" }), (req, res) => {
 *   const result = verifyAndParse(req.headers, req.body, process.env.NODAL_WEBHOOK_SECRET!);
 *   if (!result.ok) return res.status(400).json({ error: result.error });
 *   if (isTaskResult(result.event)) handleTask(result.event);
 *   res.sendStatus(204);
 * });
 * ```
 */

import { createHmac, timingSafeEqual } from "crypto";

/** The AgentResult sent after every task (no `event` field). */
export interface TaskResultEvent {
  success: boolean;
  taskType: string;
  data?: unknown;
  error?: string;
  errorType?: string;
  statusCode?: number;
  correlationId?: string;
  approvalId?: string;
  pendingApproval?: boolean;
  durationMs?: number;
  sequenceIndex?: number;
}

export interface AgentStateEvent {
  event: "agent.paused" | "agent.resumed";
  paused: boolean;
  reason?: string;
  timestamp: string;
}

export interface ChannelExpiredEvent {
  event: "mpp.channel_expired";
  channelId: string;
  participant: string;
  asset: string;
  totalAmount: string;
  openedAt: string;
  timeoutAt: string;
  timestamp: string;
}

export type WebhookEvent = TaskResultEvent | AgentStateEvent | ChannelExpiredEvent;

export const isTaskResult = (e: WebhookEvent): e is TaskResultEvent => !("event" in e);
export const isAgentStateEvent = (e: WebhookEvent): e is AgentStateEvent =>
  "event" in e && (e.event === "agent.paused" || e.event === "agent.resumed");
export const isChannelExpiredEvent = (e: WebhookEvent): e is ChannelExpiredEvent =>
  "event" in e && e.event === "mpp.channel_expired";

export type VerifyAndParseResult =
  | { ok: true; event: WebhookEvent; deliveryId: string | undefined }
  | { ok: false; error: string };

export interface VerifyAndParseOptions {
  /** Maximum clock skew between sender and receiver, in seconds. Default 300. */
  toleranceSec?: number;
  /** Current time in Unix seconds; overridable for tests. */
  nowSec?: number;
}

type HeaderBag = Record<string, string | string[] | undefined>;

function header(headers: HeaderBag, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) return Array.isArray(value) ? value[0] : value;
  }
  return undefined;
}

/**
 * Verify the signature of a webhook delivery and parse its body.
 *
 * Pass the RAW request body (a string or Buffer), not a re-serialised object:
 * the signature covers the exact bytes that were sent. The signed text is
 * `${X-Nodal-Timestamp}.${body}` with HMAC-SHA256 and the shared secret.
 * Deliveries whose timestamp is outside the tolerance window are rejected.
 * Never throws; failures come back as `{ ok: false, error }`.
 */
export function verifyAndParse(
  headers: HeaderBag,
  rawBody: string | Buffer,
  secret: string,
  options: VerifyAndParseOptions = {}
): VerifyAndParseResult {
  const body = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
  const signature = header(headers, "x-nodal-signature");
  const timestamp = header(headers, "x-nodal-timestamp");
  if (!signature || !/^[0-9a-fA-F]{64}$/.test(signature)) {
    return { ok: false, error: "missing or malformed X-Nodal-Signature" };
  }
  if (!timestamp || !/^[0-9]+$/.test(timestamp)) {
    return { ok: false, error: "missing or malformed X-Nodal-Timestamp" };
  }
  const ts = Number(timestamp);
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - ts) > (options.toleranceSec ?? 300)) {
    return { ok: false, error: "timestamp outside the tolerance window" };
  }

  const expected = createHmac("sha256", secret).update(`${ts}.${body}`).digest();
  const received = Buffer.from(signature, "hex");
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return { ok: false, error: "signature does not match" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { ok: false, error: "body is not valid JSON" };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "body is not a JSON object" };
  }
  const obj = parsed as Record<string, unknown>;
  const isLifecycle = typeof obj.event === "string";
  if (!isLifecycle && typeof obj.taskType !== "string") {
    return { ok: false, error: "body is neither a task result nor a known event" };
  }
  return { ok: true, event: obj as unknown as WebhookEvent, deliveryId: header(headers, "x-nodal-delivery-id") };
}
