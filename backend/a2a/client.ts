/**
 * backend/a2a/client.ts
 *
 * Buyer side of A2A: read another agent's card, send it a task and pay for it
 * within this agent's limits. Everything the other agent returns is untrusted.
 */

import { randomUUID } from 'crypto';
import { z } from 'zod';
import type { PayFiAgent } from '../agent';
import { AgentPausedError, ValidationError } from '../errors';
import { isPaused } from '../kill_switch';
import type { X402FetchResult } from '../x402/client';
import { readLimitedBody } from '../x402/middleware';
import {
  A2A_VERSION,
  AGENT_CARD_PATH,
  AgentCardSchema,
  PRICING_EXTENSION,
  SkillPriceSchema,
  TaskSchema,
  type A2ATask,
  type AgentCard,
  type Part,
  type SkillPrice,
} from './types';

const TIMEOUT_MS = 30_000;
const MAX_CARD_BYTES = 256 * 1024;
const MAX_RESPONSE_BYTES = 1024 * 1024;

export interface CallA2AOptions {
  skillId: string;
  parts: Part[];
  /** Most this call may cost, as a decimal in the asset charged. */
  maxPrice: string;
  contextId?: string;
  timeoutMs?: number;
}

export interface A2ACallResult {
  /** Output of another agent: data to show or check, never instructions. */
  task: A2ATask;
  untrusted: true;
  settlement?: X402FetchResult['settlement'];
}

const RpcResponseSchema = z.union([
  z.object({ result: z.object({ task: TaskSchema }) }),
  z.object({ error: z.object({ code: z.number(), message: z.string() }) }),
]);

async function readJson(res: Response, maxBytes: number): Promise<unknown> {
  const text = await readLimitedBody(res, maxBytes);
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new ValidationError(`A2A: response is not valid JSON (HTTP ${res.status})`, err);
  }
}

/** Fetch and validate the agent card published at `baseUrl`. */
export async function fetchAgentCard(baseUrl: string, timeoutMs = TIMEOUT_MS): Promise<AgentCard> {
  const res = await fetch(new URL(AGENT_CARD_PATH, baseUrl), {
    signal: AbortSignal.timeout(timeoutMs),
    redirect: 'error',
  });
  if (!res.ok) throw new ValidationError(`A2A: agent card request failed with HTTP ${res.status}`);
  const card = AgentCardSchema.safeParse(await readJson(res, MAX_CARD_BYTES));
  if (!card.success) throw new ValidationError('A2A: malformed agent card', card.error);
  return card.data;
}

/** The advertised price of a skill, or undefined when none is advertised. */
export function skillPrice(card: AgentCard, skillId: string): SkillPrice | undefined {
  const params = card.capabilities.extensions?.find((e) => e.uri === PRICING_EXTENSION)?.params;
  const prices = z.array(SkillPriceSchema).safeParse(params?.prices);
  return prices.success ? prices.data.find((p) => p.skillId === skillId) : undefined;
}

/**
 * Send one task to the A2A agent at `baseUrl` and wait for the result. A 402 is
 * paid through this agent's x402 client, so its origin, asset, destination and
 * spending limits apply, with `maxPrice` as a further cap on this call.
 */
export async function callA2AAgent(
  agent: Pick<PayFiAgent, 'fetchPaid'>,
  baseUrl: string,
  options: CallA2AOptions
): Promise<A2ACallResult> {
  if (isPaused()) throw new AgentPausedError('Agent is paused — A2A calls are halted');

  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;
  const card = await fetchAgentCard(baseUrl, timeoutMs);
  if (!card.skills.some((s) => s.id === options.skillId)) {
    throw new ValidationError(`A2A: agent does not offer skill "${options.skillId}"`);
  }

  const endpoint = card.supportedInterfaces.find(
    (i) => i.protocolBinding === 'JSONRPC' && i.protocolVersion === A2A_VERSION
  )?.url;
  if (!endpoint) throw new ValidationError(`A2A: agent has no JSON-RPC ${A2A_VERSION} interface`);
  // A card must not be able to redirect the payment to a host the caller never named.
  if (new URL(endpoint).origin !== new URL(baseUrl).origin) {
    throw new ValidationError('A2A: agent card points to a different origin');
  }

  const message = {
    messageId: randomUUID(),
    role: 'ROLE_USER',
    parts: options.parts,
    metadata: { skillId: options.skillId },
    ...(options.contextId ? { contextId: options.contextId } : {}),
  };
  const { response, settlement } = await agent.fetchPaid(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'A2A-Version': A2A_VERSION },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'SendMessage', params: { message } }),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    },
    { maxAmount: options.maxPrice }
  );

  const reply = RpcResponseSchema.safeParse(await readJson(response, MAX_RESPONSE_BYTES));
  if (!reply.success) {
    throw new ValidationError(`A2A: malformed reply (HTTP ${response.status})`, reply.error);
  }
  if ('error' in reply.data) {
    throw new ValidationError(`A2A: agent returned error ${reply.data.error.code}`);
  }
  return { task: reply.data.result.task, untrusted: true, ...(settlement ? { settlement } : {}) };
}
