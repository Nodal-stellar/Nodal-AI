/**
 * backend/offline/offlineApi.ts
 *
 * HTTP API for offline signing (#1170). Mounted by server.ts under /offline;
 * every route needs the admin Bearer token.
 *
 *   GET  /offline/exports        pending exports (no envelopes)
 *   POST /offline/exports        { xdr, signers? } -> the export, with frames to show as QR codes
 *   GET  /offline/exports/:id    one export, with its envelope and frames
 *   POST /offline/import         { id, signedXdr } or { frames: [...] } -> verify, then submit
 */

import type http from 'http';
import { z } from 'zod';
import { config } from '../config';
import { resolveNetworkPassphrase, submitTransaction } from '../rpc_client';
import { stellarPublicKeySchema } from '../utils/stellarSchemas';
import {
  OfflineSigningError,
  fingerprint,
  fromFrames,
  offlineSigning,
  toFrames,
  type OfflineSigningService,
} from './offlineSigning';

export const OFFLINE_PATH = '/offline';

export function isOfflineRequest(req: http.IncomingMessage): boolean {
  const path = req.url?.split('?')[0] ?? '';
  return path === OFFLINE_PATH || path.startsWith(`${OFFLINE_PATH}/`);
}

function send(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
  res.end(body);
}

const CreateSchema = z.object({
  xdr: z.string().min(1),
  signers: z.array(stellarPublicKeySchema('signer')).optional(),
});
const ImportSchema = z.union([
  z.object({ id: z.string().uuid(), signedXdr: z.string().min(1) }),
  z.object({ frames: z.array(z.string()).min(1) }),
]);

const STATUS: Record<OfflineSigningError['code'], number> = {
  invalid_xdr: 400,
  bad_frames: 400,
  no_signature: 400,
  bad_signature: 422,
  mismatch: 422,
  not_found: 404,
  expired: 410,
};

export interface OfflineApiDeps {
  authenticated: boolean;
  readJson: () => Promise<unknown>;
  service?: OfflineSigningService;
  /** Submission is injectable so the API can be exercised without a network. */
  submit?: (tx: Parameters<typeof submitTransaction>[0]) => Promise<{ hash: string; ledger?: number }>;
}

export async function handleOfflineRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  deps: OfflineApiDeps
): Promise<void> {
  if (!deps.authenticated) return send(res, 401, { error: 'Unauthorized' });
  const service = deps.service ?? offlineSigning;
  const submit = deps.submit ?? (async (tx) => {
    const r = (await submitTransaction(tx)) as { hash: string; ledger?: number };
    return r;
  });
  const path = (req.url?.split('?')[0] ?? '').slice(OFFLINE_PATH.length);
  const passphrase = resolveNetworkPassphrase(config.STELLAR_NETWORK);

  try {
    if (req.method === 'GET' && path === '/exports') {
      return send(res, 200, {
        exports: service.list().map(({ xdr: _xdr, ...rest }) => ({ ...rest, fingerprint: fingerprint(rest.txHash) })),
      });
    }
    if (req.method === 'POST' && path === '/exports') {
      const input = CreateSchema.parse(await deps.readJson());
      const created = service.create(input.xdr, passphrase, [config.AGENT_PUBLIC_KEY, ...(input.signers ?? [])]);
      return send(res, 201, { export: { ...created, fingerprint: fingerprint(created.txHash) } });
    }
    const one = /^\/exports\/([0-9a-f-]{36})$/.exec(path);
    if (req.method === 'GET' && one) {
      const record = service.get(one[1]!);
      return send(res, 200, { export: { ...record, frames: toFrames(record.id, record.xdr), fingerprint: fingerprint(record.txHash) } });
    }
    if (req.method === 'POST' && path === '/import') {
      const input = ImportSchema.parse(await deps.readJson());
      let id: string;
      let signedXdr: string;
      if ('frames' in input) {
        ({ id, xdr: signedXdr } = fromFrames(input.frames));
      } else {
        ({ id, signedXdr } = input);
      }
      const signed = service.accept(id, signedXdr);
      const result = await submit(signed);
      return send(res, 200, { txHash: result.hash, ledger: result.ledger });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    if (err instanceof OfflineSigningError) return send(res, STATUS[err.code], { error: err.message, code: err.code });
    if (err instanceof z.ZodError) return send(res, 400, { error: 'Invalid request', issues: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`) });
    return send(res, 500, { error: err instanceof Error ? err.message : 'Offline signing failed' });
  }
}
