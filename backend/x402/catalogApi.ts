/**
 * backend/x402/catalogApi.ts
 *
 * HTTP management API for the service catalog (#1167). Mounted by
 * server.ts under /catalog; every route needs the admin Bearer token.
 *
 *   GET    /catalog        list entries with today's usage
 *   POST   /catalog        add an entry
 *   PATCH  /catalog/:id    change an entry
 *   DELETE /catalog/:id    remove an entry
 */

import type http from 'http';
import { ZodError } from 'zod';
import { serviceCatalog, type ServiceCatalog } from './serviceCatalog';

export const CATALOG_PATH = '/catalog';

export function isCatalogRequest(req: http.IncomingMessage): boolean {
  const path = req.url?.split('?')[0] ?? '';
  return path === CATALOG_PATH || path.startsWith(`${CATALOG_PATH}/`);
}

function send(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

export async function handleCatalogRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  deps: { authenticated: boolean; readJson: () => Promise<unknown>; catalog?: ServiceCatalog }
): Promise<void> {
  const catalog = deps.catalog ?? serviceCatalog;
  if (!deps.authenticated) return send(res, 401, { error: 'Unauthorized' });

  const path = req.url?.split('?')[0] ?? '';
  const id = path.length > CATALOG_PATH.length + 1 ? decodeURIComponent(path.slice(CATALOG_PATH.length + 1)) : null;

  try {
    if (req.method === 'GET' && id === null) return send(res, 200, { entries: catalog.list() });

    if (req.method === 'POST' && id === null) {
      return send(res, 201, { entry: catalog.add(await deps.readJson()) });
    }
    if (req.method === 'PATCH' && id !== null) {
      const entry = catalog.update(id, await deps.readJson());
      return entry ? send(res, 200, { entry }) : send(res, 404, { error: 'Catalog entry not found' });
    }
    if (req.method === 'DELETE' && id !== null) {
      return catalog.remove(id) ? send(res, 200, { removed: id }) : send(res, 404, { error: 'Catalog entry not found' });
    }
    return send(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    if (err instanceof ZodError) {
      return send(res, 400, { error: 'Invalid catalog entry', issues: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    }
    return send(res, 400, { error: 'Request body must be JSON' });
  }
}
