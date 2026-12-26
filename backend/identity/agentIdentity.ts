/**
 * backend/identity/agentIdentity.ts
 *
 * The agent's public identity page (#1155).
 *
 * A seller receiving money from an agent can fetch a document that says who
 * runs it, what its public key is and what limits it operates under:
 *
 *   GET /.well-known/nodal-agent.json   the signed document
 *   GET /.well-known/nodal-agent.toml   a stellar.toml section with the same facts
 *
 * The JSON document is signed by the agent's own key, so a seller can check that
 * it was produced by the holder of the public key it names, and that nobody
 * edited it on the way. Nothing secret is included: limits are shown as the
 * numbers the agent enforces, and the policy is represented by its hash.
 */

import { createHash } from 'crypto';
import { Keypair } from '@stellar/stellar-sdk';
import type { Signer } from '../signer';

export const IDENTITY_VERSION = 1;

export interface AgentIdentityInput {
  network: string;
  /** Human name of whoever runs the agent. */
  operatorName: string;
  /** How to reach the operator (email or URL). */
  operatorContact?: string | undefined;
  /** Facts about the limits, already in human-readable form. */
  limits: Record<string, string>;
  /** Anything that identifies the policy in force; hashed, never published. */
  policySource: unknown;
  /** Origin this document is served from, for the toml section. */
  identityUrl?: string | undefined;
}

export interface AgentIdentityDocument {
  version: number;
  agent: { publicKey: string; network: string };
  operator: { name: string; contact?: string };
  policy: { hash: string; limits: Record<string, string>; summary: string[] };
  generatedAt: string;
  /** Base64 Ed25519 signature by `agent.publicKey` over the canonical JSON of the rest. */
  signature: string;
}

/** JSON with sorted keys, so signer and verifier hash the same bytes. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function hashPolicy(source: unknown): string {
  return createHash('sha256').update(canonicalJson(source)).digest('hex');
}

/** One plain-language line per limit, e.g. "Daily spending limit: 100". */
export function summarizeLimits(limits: Record<string, string>): string[] {
  return Object.entries(limits).map(([name, value]) => `${name}: ${value}`);
}

function unsigned(doc: AgentIdentityDocument): Omit<AgentIdentityDocument, 'signature'> {
  const { signature: _signature, ...rest } = doc;
  return rest;
}

/** Build and sign the identity document. */
export function buildAgentIdentity(
  signer: Signer,
  input: AgentIdentityInput,
  now: Date = new Date()
): AgentIdentityDocument {
  const body: Omit<AgentIdentityDocument, 'signature'> = {
    version: IDENTITY_VERSION,
    agent: { publicKey: signer.publicKey(), network: input.network },
    operator: {
      name: input.operatorName,
      ...(input.operatorContact ? { contact: input.operatorContact } : {}),
    },
    policy: {
      hash: hashPolicy(input.policySource),
      limits: input.limits,
      summary: summarizeLimits(input.limits),
    },
    generatedAt: now.toISOString(),
  };
  const signature = signer.sign(Buffer.from(canonicalJson(body), 'utf8')).toString('base64');
  return { ...body, signature };
}

/**
 * Check a document the way a seller would: the signature must verify under the
 * public key the document itself names. (Trust in that key comes from
 * elsewhere, for example the key the seller was paid from.)
 */
export function verifyAgentIdentity(doc: AgentIdentityDocument): boolean {
  try {
    const kp = Keypair.fromPublicKey(doc.agent.publicKey);
    return kp.verify(Buffer.from(canonicalJson(unsigned(doc)), 'utf8'), Buffer.from(doc.signature, 'base64'));
  } catch {
    return false;
  }
}

const tomlString = (v: string): string => JSON.stringify(v);

/** A stellar.toml section with the same facts, for the operator's own stellar.toml. */
export function renderStellarTomlSection(doc: AgentIdentityDocument, identityUrl?: string): string {
  const lines = [
    '[[AGENTS]]',
    `PUBLIC_KEY = ${tomlString(doc.agent.publicKey)}`,
    `NETWORK = ${tomlString(doc.agent.network)}`,
    `OPERATOR = ${tomlString(doc.operator.name)}`,
  ];
  if (doc.operator.contact) lines.push(`CONTACT = ${tomlString(doc.operator.contact)}`);
  lines.push(`POLICY_HASH = ${tomlString(doc.policy.hash)}`);
  if (identityUrl) lines.push(`IDENTITY_URL = ${tomlString(identityUrl)}`);
  lines.push(`LIMITS = [${doc.policy.summary.map(tomlString).join(', ')}]`);
  return lines.join('\n') + '\n';
}
