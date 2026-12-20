/**
 * backend/identity/identityApi.ts
 *
 * Public routes for the agent identity page (#1155). No Bearer token: the point
 * is that sellers can read it. Publication is opt-in: until AGENT_OPERATOR_NAME
 * is set the routes answer 404, so an agent never publishes an operator it was
 * not told about.
 *
 * Settings (environment):
 *   AGENT_OPERATOR_NAME     required to publish; who runs the agent
 *   AGENT_OPERATOR_CONTACT  optional; email or URL
 *   AGENT_IDENTITY_URL      optional; where this document is served, for the toml section
 */

import type http from 'http';
import { config } from '../config';
import type { Signer } from '../signer';
import { buildAgentIdentity, renderStellarTomlSection } from './agentIdentity';

export const IDENTITY_JSON_PATH = '/.well-known/nodal-agent.json';
export const IDENTITY_TOML_PATH = '/.well-known/nodal-agent.toml';

export function isIdentityRequest(req: http.IncomingMessage): boolean {
  const path = req.url?.split('?')[0];
  return req.method === 'GET' && (path === IDENTITY_JSON_PATH || path === IDENTITY_TOML_PATH);
}

/** The limits shown to sellers, as the numbers this agent enforces. */
export function publicLimits(): Record<string, string> {
  const limits: Record<string, string> = {
    'Spending limit per window': config.AGENT_SPENDING_LIMIT,
    'Window (hours)': String(config.SPENDING_WINDOW_MS / 3_600_000),
    'Payment destinations': config.PAYMENT_DESTINATION_POLICY,
  };
  if (config.APPROVAL_THRESHOLD) limits['Human approval above'] = config.APPROVAL_THRESHOLD;
  if (config.X402_MAX_PRICE) limits['Max price per x402 call'] = config.X402_MAX_PRICE;
  for (const [asset, limit] of config.SPENDING_LIMITS_MAP) limits[`Limit for ${asset}`] = limit;
  return limits;
}

function send(res: http.ServerResponse, status: number, type: string, body: string): void {
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*', // public by design
    'Cache-Control': 'public, max-age=300',
  });
  res.end(body);
}

export function handleIdentityRequest(req: http.IncomingMessage, res: http.ServerResponse, signer: Signer): void {
  // eslint-disable-next-line no-restricted-properties
  const env = process.env;
  const operatorName = env.AGENT_OPERATOR_NAME?.trim();
  if (!operatorName) {
    send(res, 404, 'application/json', JSON.stringify({ error: 'Agent identity is not published' }));
    return;
  }

  const limits = publicLimits();
  const doc = buildAgentIdentity(signer, {
    network: config.STELLAR_NETWORK,
    operatorName,
    operatorContact: env.AGENT_OPERATOR_CONTACT?.trim() || undefined,
    limits,
    policySource: {
      limits,
      destinationPolicy: config.PAYMENT_DESTINATION_POLICY,
    },
  });

  const path = req.url?.split('?')[0];
  if (path === IDENTITY_TOML_PATH) {
    send(res, 200, 'text/plain; charset=utf-8', renderStellarTomlSection(doc, env.AGENT_IDENTITY_URL?.trim() || undefined));
  } else {
    send(res, 200, 'application/json', JSON.stringify(doc, null, 2));
  }
}
