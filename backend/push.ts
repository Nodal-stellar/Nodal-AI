/**
 * backend/push.ts
 *
 * Web Push for new approvals. The push carries NO payload: it only wakes the
 * dashboard's service worker, which shows a generic "approval waiting"
 * notification. Nothing about the payment (amount, payee) travels through the
 * push service, and no payload encryption is needed. Tapping the notification
 * opens the dashboard, where the Bearer token gates the actual data.
 *
 * Configure with VAPID_PUBLIC_KEY (base64url, 65-byte uncompressed P-256
 * point), VAPID_PRIVATE_KEY (base64url, 32-byte scalar) and optionally
 * VAPID_SUBJECT (a mailto: or https: URL). Unset keys disable push.
 *
 * Subscriptions are kept in memory: after a restart each device re-subscribes
 * the next time the dashboard opens.
 */

import { createPrivateKey, createSign } from 'crypto';
import { logger } from './utils/logger';

export interface PushSubscriptionJson {
  endpoint: string;
}

const subscriptions = new Map<string, PushSubscriptionJson>();

const b64u = (buf: Buffer): string => buf.toString('base64url');

export function pushConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env['VAPID_PUBLIC_KEY'] && env['VAPID_PRIVATE_KEY']);
}

export function vapidPublicKey(env: NodeJS.ProcessEnv = process.env): string | null {
  return env['VAPID_PUBLIC_KEY'] ?? null;
}

/** Only https push-service endpoints are stored. */
export function addSubscription(sub: unknown): boolean {
  const endpoint = (sub as PushSubscriptionJson | null)?.endpoint;
  if (typeof endpoint !== 'string') return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || endpoint.length > 2048) return false;
  subscriptions.set(endpoint, { endpoint });
  return true;
}

export function removeSubscription(endpoint: string): void {
  subscriptions.delete(endpoint);
}

export function subscriptionCount(): number {
  return subscriptions.size;
}

/** ES256 VAPID JWT for a push service origin (RFC 8292). */
export function vapidAuthHeader(
  audience: string,
  env: NodeJS.ProcessEnv = process.env,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): string {
  const pub = Buffer.from(env['VAPID_PUBLIC_KEY'] ?? '', 'base64url');
  const d = env['VAPID_PRIVATE_KEY'] ?? '';
  if (pub.length !== 65 || pub[0] !== 0x04) throw new Error('VAPID_PUBLIC_KEY must be a 65-byte uncompressed P-256 point');
  const key = createPrivateKey({
    key: { kty: 'EC', crv: 'P-256', d, x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
    format: 'jwk',
  });
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(
    Buffer.from(
      JSON.stringify({
        aud: audience,
        exp: nowSeconds + 12 * 3600,
        sub: env['VAPID_SUBJECT'] ?? 'mailto:admin@example.invalid',
      })
    )
  );
  const signature = createSign('SHA256')
    .update(`${header}.${claims}`)
    .sign({ key, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${header}.${claims}.${b64u(signature)}, k=${env['VAPID_PUBLIC_KEY']}`;
}

/** Wake every subscribed device. Dead subscriptions (404/410) are dropped. */
export async function notifyApprovalWaiting(fetchImpl: typeof fetch = fetch): Promise<number> {
  if (!pushConfigured()) return 0;
  let sent = 0;
  for (const { endpoint } of [...subscriptions.values()]) {
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          Authorization: vapidAuthHeader(new URL(endpoint).origin),
          TTL: '3600',
          Urgency: 'high',
          'Content-Length': '0',
        },
      });
      if (res.status === 404 || res.status === 410) subscriptions.delete(endpoint);
      else if (res.ok) sent++;
      else logger.warn({ status: res.status }, 'Push service rejected a notification');
    } catch (err) {
      logger.warn({ err: String(err) }, 'Push delivery failed');
    }
  }
  return sent;
}
