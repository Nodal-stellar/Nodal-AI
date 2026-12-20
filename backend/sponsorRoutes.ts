/**
 * backend/sponsorRoutes.ts
 *
 * HTTP surface of the fee-sponsorship service (see sponsor.ts):
 *   POST /sponsor/fee-bump   { innerTxXdr }   Bearer: a SPONSOR_TOKENS user
 *   GET  /sponsor/stats                       Bearer: the admin token
 */

import type http from 'http';
import { config } from './config';
import { resolveNetworkPassphrase } from './rpc_client';
import { FeeBumpTool } from './tools/FeeBumpTool';
import { identifySponsoredUser, sponsor, sponsorStats, SponsorError } from './sponsor';

export interface SponsorRouteDeps {
  isAdmin(req: http.IncomingMessage): boolean;
  readJsonBody(req: http.IncomingMessage): Promise<unknown>;
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

function bearer(req: http.IncomingMessage): string | undefined {
  const [scheme, token] = (req.headers['authorization'] ?? '').split(' ');
  return scheme?.toLowerCase() === 'bearer' ? token : undefined;
}

let tool: FeeBumpTool | undefined;

/** @returns true when the request was handled here. */
export function handleSponsorRoute(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  deps: SponsorRouteDeps
): boolean {
  const path = req.url?.split('?')[0] ?? '';

  if (req.method === 'GET' && path === '/sponsor/stats') {
    if (!deps.isAdmin(req)) send(res, 401, { error: 'Unauthorized' });
    else send(res, 200, { users: sponsorStats() });
    return true;
  }

  if (req.method === 'POST' && path === '/sponsor/fee-bump') {
    const user = identifySponsoredUser(bearer(req));
    if (!user) {
      send(res, 401, { error: 'Unauthorized' });
      return true;
    }
    void deps.readJsonBody(req).then(
      async (body) => {
        const xdr = (body as { innerTxXdr?: unknown } | null)?.innerTxXdr;
        if (typeof xdr !== 'string' || !xdr) {
          send(res, 400, { error: 'innerTxXdr is required' });
          return;
        }
        try {
          tool ??= new FeeBumpTool();
          const feeBump = tool;
          const out = await sponsor(user, xdr, resolveNetworkPassphrase(config.STELLAR_NETWORK), (x) =>
            feeBump.execute({ innerTxXdr: x, baseFeeMultiplier: 2 })
          );
          send(res, 200, out);
        } catch (err) {
          if (err instanceof SponsorError) send(res, err.status, { error: err.message });
          else send(res, 502, { error: 'The fee-bump could not be submitted' });
        }
      },
      () => send(res, 400, { error: 'Invalid JSON body' })
    );
    return true;
  }

  return false;
}
