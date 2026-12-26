/**
 * Turns a typed goal into a plan of testnet payments. An LLM is used when one is
 * configured; otherwise, or when it fails, a small rule-based parser is.
 * Either way the result is validated here and runs only after approval.
 */

import { StrKey } from '@stellar/stellar-sdk';
import { z } from 'zod';

/** Stands for the session's second throwaway account. */
export const FRIEND = 'friend';
const MAX_XLM_PER_STEP = 100;
const MAX_STEPS = 3;
const LLM_TIMEOUT_MS = 15_000;

const StepSchema = z.strictObject({
  type: z.literal('payment'),
  destination: z
    .string()
    .refine((d) => d === FRIEND || StrKey.isValidEd25519PublicKey(d), 'must be a Stellar address'),
  amount: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,7})?$/)
    .refine((a) => Number(a) > 0 && Number(a) <= MAX_XLM_PER_STEP, {
      message: `must be between 0 and ${MAX_XLM_PER_STEP} XLM`,
    }),
});
const StepsSchema = z.array(StepSchema).min(1).max(MAX_STEPS);

export type Step = z.infer<typeof StepSchema>;
export interface Plan {
  steps: Step[];
  source: 'llm' | 'mock';
}
export interface LlmConfig {
  /** OpenAI-compatible chat completions URL. */
  url: string;
  apiKey: string;
  model: string;
}

/** Shown to the visitor, unlike any other error. */
export class GoalError extends Error {}

const PROMPT = `Turn the user's goal into Stellar testnet payments.
Reply with only a JSON array of 1 to ${MAX_STEPS} objects:
{"type":"payment","destination":"<G... address, or \\"${FRIEND}\\">","amount":"<XLM as a decimal string>"}
Use "${FRIEND}" when the goal names no address. Amounts are at most ${MAX_XLM_PER_STEP}.
Reply [] if the goal is not about sending XLM.`;

/** Parses goals such as "send 5 XLM to a friend and 2 XLM to G…". */
export function mockPlan(goal: string): Step[] {
  const pattern = /(\d+(?:\.\d+)?)\s*(?:xlm|lumens?)(?:\s+to\s+(G[A-Z2-7]{55})\b)?/gi;
  const steps = [...goal.matchAll(pattern)].map(([, amount, destination]) => ({
    type: 'payment',
    destination: destination?.toUpperCase() ?? FRIEND,
    amount,
  }));
  if (steps.length === 0) throw new GoalError('Try a goal like "send 5 XLM to a friend".');

  const parsed = StepsSchema.safeParse(steps);
  if (!parsed.success) {
    throw new GoalError(
      `Use up to ${MAX_STEPS} payments of at most ${MAX_XLM_PER_STEP} XLM, to valid addresses.`
    );
  }
  return parsed.data;
}

async function llmPlan(goal: string, llm: LlmConfig): Promise<Step[]> {
  const res = await fetch(llm.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${llm.apiKey}` },
    body: JSON.stringify({
      model: llm.model,
      max_tokens: 500,
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: goal },
      ],
    }),
    signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`LLM returned HTTP ${res.status}`);
  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = body.choices?.[0]?.message?.content ?? '';
  return StepsSchema.parse(JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1)));
}

export async function createPlan(goal: string, llm?: LlmConfig): Promise<Plan> {
  if (llm) {
    try {
      return { steps: await llmPlan(goal, llm), source: 'llm' };
    } catch (err) {
      console.warn('LLM planning failed, using the mock planner:', (err as Error).message);
    }
  }
  return { steps: mockPlan(goal), source: 'mock' };
}
