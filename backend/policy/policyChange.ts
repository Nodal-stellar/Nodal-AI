/**
 * backend/policy/policyChange.ts
 *
 * Policy changes proposed by chat (#1169).
 *
 * "Raise my daily limit to $50" can be turned into a `policy_change` task by
 * the planner. The task never applies itself: the agent ALWAYS holds it for
 * approval (by a named approver when one is given), the approval shows the diff
 * of the policy, and the change is written to the audit log when it is applied.
 * MCP calls cannot skip this, because the rule lives in the agent, not in the
 * caller.
 *
 * The policy is the `nodal.policy.yaml` document described by PolicySchema
 * (path: NODAL_POLICY_FILE, default `nodal.policy.yaml`).
 */

import { createHash } from 'crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { parse, stringify } from 'yaml';
import { z } from 'zod';
import { PolicySchema, type Policy } from './schema';

export interface PolicyDiffEntry {
  /** Dotted path, e.g. `limits.global` or `destinations.list`. */
  path: string;
  before: unknown;
  after: unknown;
}

export function policyFilePath(): string {
  // eslint-disable-next-line no-restricted-properties
  return process.env.NODAL_POLICY_FILE ?? 'nodal.policy.yaml';
}

/** Read the current policy; a missing file is the empty policy. */
export function readPolicyFile(path: string = policyFilePath()): { policy: Policy; hash: string } {
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  const raw = text.trim() === '' ? { version: 1 } : parse(text);
  return { policy: PolicySchema.parse(raw), hash: createHash('sha256').update(text).digest('hex') };
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Apply a patch to a policy: objects merge key by key, anything else (arrays
 * included) replaces, and `null` removes the key.
 */
export function applyPolicyPatch(base: unknown, patch: unknown): unknown {
  if (!isPlainObject(patch) || !isPlainObject(base)) return patch;
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === null) delete out[key];
    else out[key] = applyPolicyPatch(out[key], value);
  }
  return out;
}

/** Every leaf that differs between two policies, sorted by path. */
export function diffPolicy(before: unknown, after: unknown, prefix = ''): PolicyDiffEntry[] {
  if (isPlainObject(before) && isPlainObject(after)) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
    return keys.flatMap((k) => diffPolicy(before[k], after[k], prefix ? `${prefix}.${k}` : k));
  }
  return JSON.stringify(before) === JSON.stringify(after) ? [] : [{ path: prefix, before, after }];
}

/** One line per change, for approvals, logs and chat. */
export function formatPolicyDiff(diff: readonly PolicyDiffEntry[]): string {
  if (diff.length === 0) return 'No change.';
  const show = (v: unknown) => (v === undefined ? '(unset)' : JSON.stringify(v));
  return diff.map((d) => `${d.path}: ${show(d.before)} -> ${show(d.after)}`).join('\n');
}

export interface PolicyChangeProposal {
  /** The patch, to be applied to the policy that has `baseHash`. */
  patch: Record<string, unknown>;
  /** Fingerprint of the policy file the proposal was computed against. */
  baseHash: string;
  diff: PolicyDiffEntry[];
  proposed: Policy;
}

/**
 * Validate a patch against the current policy and compute its diff.
 * @throws ZodError if the result is not a valid policy.
 */
export function buildPolicyChange(patch: Record<string, unknown>, path: string = policyFilePath()): PolicyChangeProposal {
  const { policy, hash } = readPolicyFile(path);
  const proposed = PolicySchema.parse(applyPolicyPatch(policy, patch));
  return { patch, baseHash: hash, diff: diffPolicy(policy, proposed), proposed };
}

export const PolicyChangeInputSchema = z.object({
  /** What to change, in the shape of nodal.policy.yaml. `null` removes a key. */
  patch: z.record(z.string(), z.unknown()),
  /** Why, in the requester's words. Shown in the approval. */
  reason: z.string().max(500).optional(),
  /** The only approver allowed to approve this change. Anyone entitled to approve if omitted. */
  approver: z.string().min(1).max(100).optional(),
  /** Set by `proposePolicyChange`: the policy the diff was computed against. */
  baseHash: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  /** Set by `proposePolicyChange`: the diff shown to the approver. */
  diff: z.array(z.object({ path: z.string(), before: z.unknown(), after: z.unknown() })).optional(),
});
export type PolicyChangeInput = z.infer<typeof PolicyChangeInputSchema>;

/**
 * Turn a request into a `policy_change` task payload that carries its diff.
 * Run the result with `agent.run({ type: 'policy_change', payload })`; the
 * agent holds it for approval.
 */
export function proposePolicyChange(
  patch: Record<string, unknown>,
  options: { reason?: string; approver?: string; path?: string } = {}
): PolicyChangeInput {
  const built = buildPolicyChange(patch, options.path);
  return {
    patch,
    ...(options.reason !== undefined ? { reason: options.reason } : {}),
    ...(options.approver !== undefined ? { approver: options.approver } : {}),
    baseHash: built.baseHash,
    diff: built.diff,
  };
}

/**
 * Apply an approved change. Refuses if the policy file changed since the
 * proposal, so an approval always applies exactly the diff that was shown.
 * Writes atomically (temporary file, then rename).
 */
export function applyPolicyChange(input: PolicyChangeInput, path: string = policyFilePath()): PolicyDiffEntry[] {
  const built = buildPolicyChange(input.patch, path);
  if (input.baseHash && input.baseHash !== built.baseHash) {
    throw new Error('The policy changed since this change was proposed. Propose it again.');
  }
  if (built.diff.length === 0) return [];
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, stringify(built.proposed), { mode: 0o600 });
  renameSync(tmp, path);
  return built.diff;
}
