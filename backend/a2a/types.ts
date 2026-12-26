/**
 * backend/a2a/types.ts
 *
 * The subset of A2A 1.0 (JSON-RPC binding) that Nodal speaks. See
 * docs/design/a2a.md.
 */

import { z } from 'zod';

export const A2A_VERSION = '1.0';
export const AGENT_CARD_PATH = '/.well-known/agent-card.json';
/** Pre-1.0 location, served as an alias for older clients. */
export const LEGACY_AGENT_CARD_PATH = '/.well-known/agent.json';
/** Identifies the card extension that advertises x402 prices per skill. */
export const PRICING_EXTENSION =
  'https://nodal-stellar.github.io/Nodal-AI/design/a2a#x402-pricing-v1';

export const PartSchema = z.object({
  text: z.string().optional(),
  data: z.unknown().optional(),
  mediaType: z.string().optional(),
});
export type Part = z.infer<typeof PartSchema>;

export const MessageSchema = z.object({
  messageId: z.string().min(1).max(200),
  contextId: z.string().max(200).optional(),
  role: z.literal('ROLE_USER'),
  parts: z.array(PartSchema).min(1).max(20),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type Message = z.infer<typeof MessageSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  contextId: z.string(),
  status: z.object({ state: z.string(), timestamp: z.string().optional() }),
  artifacts: z
    .array(z.object({ artifactId: z.string(), parts: z.array(PartSchema) }))
    .optional(),
});
export type A2ATask = z.infer<typeof TaskSchema>;

export const SkillPriceSchema = z.object({
  skillId: z.string(),
  price: z.string(),
  asset: z.string(),
  network: z.string(),
});
export type SkillPrice = z.infer<typeof SkillPriceSchema>;

export const AgentCardSchema = z.object({
  name: z.string(),
  description: z.string(),
  version: z.string(),
  supportedInterfaces: z.array(
    z.object({ url: z.string().url(), protocolBinding: z.string(), protocolVersion: z.string() })
  ),
  capabilities: z.object({
    streaming: z.boolean().optional(),
    pushNotifications: z.boolean().optional(),
    extensions: z
      .array(
        z.object({
          uri: z.string(),
          description: z.string().optional(),
          required: z.boolean().optional(),
          params: z.record(z.string(), z.unknown()).optional(),
        })
      )
      .optional(),
  }),
  defaultInputModes: z.array(z.string()),
  defaultOutputModes: z.array(z.string()),
  skills: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      tags: z.array(z.string()),
    })
  ),
});
export type AgentCard = z.infer<typeof AgentCardSchema>;

export const RPC_ERRORS = {
  parse: -32700,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  taskNotFound: -32001,
  versionNotSupported: -32009,
} as const;
