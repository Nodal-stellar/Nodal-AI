/**
 * backend/policy/schema.ts
 *
 * Schema for `nodal.policy.yaml` (#1143): one reviewable file holding the
 * agent's money rules — per-asset limits, approval tiers, destination
 * allow/deny lists, velocity rules (#1144), time windows (#1144), per-tool
 * rules and budget envelopes (#1145).
 *
 * Deliberately dependency-free apart from zod, so the CLI, config.ts and the
 * tests can all import it without pulling in the agent.
 */

import { z } from 'zod';

/** Positive Stellar decimal with at most 7 decimal places. */
export const PolicyAmountSchema = z
  .string()
  .regex(
    /^(?!0+(\.0+)?$)\d+(\.\d{1,7})?$/,
    "must be a positive decimal string with up to 7 decimals (e.g. '100' or '0.5')"
  );

/** Canonical asset key: "XLM" or "CODE:ISSUER". */
export const PolicyAssetKeySchema = z
  .string()
  .regex(
    /^(XLM|[A-Za-z0-9]{1,12}:G[A-Z2-7]{55})$/,
    'must be "XLM" or "CODE:ISSUER" (issuer is a 56-char G-address)'
  );

const AssetLimitsSchema = z.record(PolicyAssetKeySchema, PolicyAmountSchema);

/** Per-category spending limit (#1149), e.g. 'data APIs': { limit: '20', window_ms: 86400000 }. */
export const CategoryLimitSchema = z.strictObject({
  limit: PolicyAmountSchema,
  /** Rolling window for this category in ms; defaults to limits.window_ms. */
  window_ms: z.number().int().min(100).optional(),
});
export type CategoryLimit = z.infer<typeof CategoryLimitSchema>;

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM (24h)');

export const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Max transactions per sliding window (#1144). */
export const VelocityRuleSchema = z.strictObject({
  id: z.string().min(1).optional(),
  max_count: z.number().int().positive(),
  window_ms: z.number().int().min(1_000),
  /** Only count / apply to tasks spending this asset. */
  asset: PolicyAssetKeySchema.optional(),
  /** Only count / apply to this task type (e.g. "stellar_payment"). */
  tool: z.string().min(1).optional(),
});
export type VelocityRule = z.infer<typeof VelocityRuleSchema>;

/** Per-destination daily cap on count and/or amount (#1144). */
export const DestinationDailyCapSchema = z
  .strictObject({
    id: z.string().min(1).optional(),
    max_count: z.number().int().positive().optional(),
    max_amount: PolicyAmountSchema.optional(),
    asset: PolicyAssetKeySchema.optional(),
    tool: z.string().min(1).optional(),
  })
  .refine((r) => r.max_count !== undefined || r.max_amount !== undefined, {
    message: 'per-destination cap needs max_count and/or max_amount',
  })
  .refine((r) => r.max_amount === undefined || r.asset !== undefined, {
    message: 'max_amount requires an asset (amounts in different assets cannot be summed)',
  });
export type DestinationDailyCap = z.infer<typeof DestinationDailyCapSchema>;

/** Allowed time window in a timezone (#1144). Several windows are a union. */
export const TimeWindowSchema = z.strictObject({
  id: z.string().min(1).optional(),
  timezone: z.string().refine(isValidTimeZone, { message: 'must be a valid IANA timezone' }),
  days: z.array(z.enum(WEEKDAYS)).min(1).optional(),
  /** Inclusive start, HH:MM. */
  start: HHMM,
  /** Exclusive end, HH:MM. start > end means the window crosses midnight. */
  end: HHMM,
  asset: PolicyAssetKeySchema.optional(),
  tool: z.string().min(1).optional(),
});
export type TimeWindowRule = z.infer<typeof TimeWindowSchema>;

/** Per-tool rules. */
export const ToolRuleSchema = z.strictObject({
  /** Always hold this tool's tasks for human approval. */
  require_approval: z.boolean().optional(),
  /** Refuse this tool entirely. */
  disabled: z.boolean().optional(),
});
export type ToolRule = z.infer<typeof ToolRuleSchema>;

/** Budget envelope (#1145). */
export const BudgetEnvelopeSchema = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/, 'id must be 1-64 chars of [A-Za-z0-9_.-]'),
  owner: z.string().min(1),
  limits: AssetLimitsSchema,
  /** ISO-8601 expiry. */
  expires_at: z.iso.datetime({ offset: true }).optional(),
  /** Rolling window for the caps; omit for a lifetime budget. */
  window_ms: z.number().int().min(1_000).optional(),
  /** sha256 (hex) of the bearer token that spends from this envelope (MCP HTTP). */
  token_sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/, 'token_sha256 must be a lowercase hex sha256')
    .optional(),
});
export type BudgetEnvelopeConfig = z.infer<typeof BudgetEnvelopeSchema>;

export const PolicySchema = z.strictObject({
  version: z.literal(1),
  limits: z
    .strictObject({
      global: PolicyAmountSchema.optional(),
      window_ms: z.number().int().min(100).optional(),
      allow_unknown_assets: z.boolean().optional(),
      assets: AssetLimitsSchema.optional(),
      categories: z.record(z.string().min(1), CategoryLimitSchema).optional(),
    })
    .optional(),
  approvals: z
    .strictObject({
      threshold: PolicyAmountSchema.optional(),
      ttl_ms: z.number().int().min(1_000).optional(),
      assets: AssetLimitsSchema.optional(),
    })
    .optional(),
  destinations: z
    .strictObject({
      mode: z.enum(['allowlist', 'denylist', 'open']),
      list: z.array(z.string().min(1)).optional(),
    })
    .optional(),
  velocity: z
    .strictObject({
      max_tx: z.array(VelocityRuleSchema).optional(),
      per_destination_daily: z.array(DestinationDailyCapSchema).optional(),
    })
    .optional(),
  time_windows: z.array(TimeWindowSchema).optional(),
  tools: z.record(z.string().min(1), ToolRuleSchema).optional(),
  budgets: z.array(BudgetEnvelopeSchema).optional(),
});

export type Policy = z.infer<typeof PolicySchema>;

/** JSON Schema for editors / CI (published as docs/public/nodal.policy.schema.json). */
export function policyJsonSchema(): unknown {
  return z.toJSONSchema(PolicySchema, { io: 'input' });
}
