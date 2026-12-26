/**
 * Pure helpers shared by the Nodal nodes. No n8n imports, so they are unit
 * tested from the main repo's test suite (tests/n8n_nodes_nodal.test.ts).
 */

import { createHmac, timingSafeEqual } from 'crypto';

/** Strip trailing slashes from a base URL. */
export function baseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

/** Webhook signature tolerance, matching the agent's own guidance. */
export const SIGNATURE_TOLERANCE_S = 5 * 60;

/**
 * Verify a Nodal webhook: X-Nodal-Signature = hex(HMAC-SHA256(secret, `${ts}.${body}`)),
 * with X-Nodal-Timestamp (Unix seconds) inside the tolerance window.
 */
export function verifyNodalSignature(
  secret: string,
  rawBody: string,
  timestamp: string | undefined,
  signature: string | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - Number(timestamp)) > SIGNATURE_TOLERANCE_S) return false;
  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(signature.replace(/^sha256=/, ''));
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface McpCall {
  jsonrpc: '2.0';
  id: string;
  method: 'tools/call';
  params: { name: string; arguments: Record<string, unknown> };
}

/** JSON-RPC body that runs one agent task through the MCP HTTP transport. */
export function mcpToolCall(name: string, args: Record<string, unknown>, id: string): McpCall {
  return { jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: dropEmpty(args) } };
}

/** Remove undefined / empty-string fields so optional inputs are not sent. */
export function dropEmpty(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== ''));
}

export type TaskOutcome =
  | { status: 'success'; data: unknown }
  | { status: 'pending_approval'; message: string }
  | { status: 'failed'; message: string };

/** Interpret an MCP JSON-RPC response from the agent. */
export function parseMcpResponse(response: unknown): TaskOutcome {
  const r = (response ?? {}) as { result?: unknown; error?: { message?: string } };
  if (r.error) {
    const message = r.error.message ?? 'Execution failed';
    return /awaiting approval/i.test(message)
      ? { status: 'pending_approval', message }
      : { status: 'failed', message };
  }
  const result = r.result as { content?: Array<{ type?: string; text?: string }> } | undefined;
  const text = result?.content?.find((c) => c.type === 'text')?.text;
  if (text !== undefined) {
    try {
      return { status: 'success', data: JSON.parse(text) };
    } catch {
      return { status: 'success', data: text };
    }
  }
  return { status: 'success', data: r.result ?? null };
}

export interface ApprovalLike {
  id: string;
  taskType: string;
  amount: string;
  payload?: unknown;
  createdAt: number;
  correlationId?: string | null;
}

/**
 * Find the approval the agent just created for a held task: newest pending
 * approval of the same task type and amount (and destination, when given).
 */
export function findHeldApproval(
  approvals: ApprovalLike[],
  taskType: string,
  amount: string,
  destination?: string
): ApprovalLike | undefined {
  return approvals
    .filter((a) => a.taskType === taskType && Number(a.amount) === Number(amount))
    .filter((a) => {
      if (!destination) return true;
      const p = (a.payload ?? {}) as { destination?: unknown };
      return p.destination === undefined || p.destination === destination;
    })
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

/** Classify an incoming Nodal webhook body for the trigger's event filter. */
export function classifyWebhook(body: unknown): 'pending_approval' | 'task_succeeded' | 'task_failed' | 'event' {
  const b = (body ?? {}) as { success?: unknown; data?: { status?: unknown }; event?: unknown };
  if (b.data?.status === 'pending_approval') return 'pending_approval';
  if (typeof b.event === 'string') return 'event';
  if (b.success === true) return 'task_succeeded';
  if (b.success === false) return 'task_failed';
  return 'event';
}
