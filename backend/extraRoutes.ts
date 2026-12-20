/**
 * backend/extraRoutes.ts
 *
 * Small HTTP routes mounted by createHealthServer ahead of its own routing:
 * Web Push subscription, run traces and the fee-sponsorship endpoint. Kept in
 * one module so server.ts only gains a single hook.
 *
 * Every route here is Bearer-authenticated through `isAuthorized`, which the
 * server passes in so this file shares its authentication rules.
 */

import type http from 'http';
import type { EventEmitter } from 'events';
import type { PayFiAgent } from './agent';
import { attachTraceRecorder, getTrace, listTraces } from './trace';
import {
  addSubscription,
  notifyApprovalWaiting,
  pushConfigured,
  removeSubscription,
  vapidPublicKey,
} from './push';

export interface ExtraRouteDeps {
  isAuthorized(req: http.IncomingMessage): boolean;
  readJsonBody(req: http.IncomingMessage): Promise<unknown>;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

const wired = new WeakSet<object>();

/** Push a wake-up whenever a task is held for approval. Safe to call twice. */
function wirePush(agent: PayFiAgent): void {
  if (wired.has(agent)) return;
  wired.add(agent);
  attachTraceRecorder(agent as unknown as EventEmitter);
  (agent as unknown as EventEmitter).on('task:held', () => {
    void notifyApprovalWaiting();
  });
}

/** @returns true when the request was handled here. */
export function handleExtraRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  agent: PayFiAgent | undefined,
  deps: ExtraRouteDeps
): boolean {
  const path = req.url?.split('?')[0] ?? '';
  if (agent) wirePush(agent);

  // Run traces: GET /traces (recent runs) and GET /traces/:id, where :id is a
  // correlation id or the id of an approval that belongs to one.
  if (req.method === 'GET' && (path === '/traces' || path.startsWith('/traces/'))) {
    if (!deps.isAuthorized(req)) {
      send(res, 401, { error: 'Unauthorized' });
      return true;
    }
    if (path === '/traces') {
      send(res, 200, { traces: listTraces() });
      return true;
    }
    const trace = getTrace(decodeURIComponent(path.slice('/traces/'.length)));
    if (!trace) send(res, 404, { error: 'No trace for that id (traces are kept in memory)' });
    else send(res, 200, trace);
    return true;
  }

  // The public key is not a secret: the browser needs it before it can subscribe.
  if (req.method === 'GET' && path === '/push/vapid-key') {
    const key = vapidPublicKey();
    if (!key || !pushConfigured()) send(res, 503, { error: 'Push is not configured' });
    else send(res, 200, { publicKey: key });
    return true;
  }

  if (path === '/push/subscribe' && (req.method === 'POST' || req.method === 'DELETE')) {
    if (!deps.isAuthorized(req)) {
      send(res, 401, { error: 'Unauthorized' });
      return true;
    }
    void deps.readJsonBody(req).then(
      (body) => {
        if (req.method === 'DELETE') {
          const endpoint = (body as { endpoint?: unknown } | null)?.endpoint;
          if (typeof endpoint === 'string') removeSubscription(endpoint);
          send(res, 200, { ok: true });
        } else if (addSubscription(body)) {
          send(res, 201, { ok: true });
        } else {
          send(res, 400, { error: 'A valid https push subscription is required' });
        }
      },
      () => send(res, 400, { error: 'Invalid JSON body' })
    );
    return true;
  }

  return false;
}
