/**
 * backend/tools/PolicyChangeTool.ts
 *
 * `policy_change`: apply an approved change to the safety policy (#1169).
 *
 * The agent never runs this without approval (see ALWAYS_APPROVAL_TASK_TYPES in
 * agent.ts), so by the time `execute` runs a human has seen the diff.
 */

import type { AgentTool, ToolContext } from './AgentTool';
import { recordAuditDecision } from '../persistence';
import {
  PolicyChangeInputSchema,
  applyPolicyChange,
  formatPolicyDiff,
  type PolicyChangeInput,
  type PolicyDiffEntry,
} from '../policy/policyChange';

export interface PolicyChangeOutput {
  applied: boolean;
  diff: PolicyDiffEntry[];
  summary: string;
}

export class PolicyChangeTool implements AgentTool<PolicyChangeInput, PolicyChangeOutput> {
  readonly name = 'policy_change';
  readonly description =
    'Propose a change to the safety policy (limits, approval thresholds, destinations). Always held for human approval, with a diff.';
  readonly inputSchema = PolicyChangeInputSchema;
  // Hidden from MCP unless value-moving tools are enabled; never runs unapproved either way.
  readonly valueMoving = true;

  async execute(input: PolicyChangeInput, ctx: ToolContext): Promise<PolicyChangeOutput> {
    const diff = applyPolicyChange(input);
    const summary = formatPolicyDiff(diff);
    ctx.logger.warn({ diff }, 'Policy changed');
    recordAuditDecision('approval_decided', input.approver ?? 'admin', {
      taskType: 'policy_change',
      correlationId: ctx.correlationId,
      amount: '0',
      detail: JSON.stringify({ event: 'policy_change_applied', reason: input.reason, diff }),
    });
    return { applied: diff.length > 0, diff, summary };
  }
}
