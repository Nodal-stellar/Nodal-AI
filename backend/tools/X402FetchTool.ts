/**
 * backend/tools/X402FetchTool.ts
 *
 * `x402_fetch`: fetch a URL with automatic x402 payment. The agent creates a
 * pending approval of this type when a guard (service catalog, price-spike)
 * holds a payment, and runs it after an operator approves. It can also be run
 * directly; the guards then apply as they do for `fetchPaid()`.
 */

import { z } from 'zod';
import type { AgentTool } from './AgentTool';
import type { X402FetchClient } from '../x402/client';

const MAX_BODY_BYTES = 64 * 1024;

export const X402FetchInputSchema = z.object({
  url: z.string().url(),
  method: z.string().regex(/^[A-Za-z]+$/).default('GET'),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.string().optional(),
  /** Set by the agent when it holds a payment: which guard held it, and why. */
  guard: z.string().optional(),
  reason: z.string().optional(),
});
export type X402FetchInput = z.infer<typeof X402FetchInputSchema>;

export interface X402FetchOutput {
  status: number;
  body: string;
  truncated: boolean;
  settlement?: unknown;
}

export class X402FetchTool implements AgentTool<X402FetchInput, X402FetchOutput> {
  readonly name = 'x402_fetch';
  readonly description =
    'Fetch a URL and pay automatically if it answers 402 (x402). Payments outside the service catalog, or priced unusually, are held for approval.';
  readonly inputSchema = X402FetchInputSchema;
  readonly valueMoving = true;

  constructor(private readonly client: () => X402FetchClient) {}

  async execute(input: X402FetchInput): Promise<X402FetchOutput> {
    const init: RequestInit = { method: input.method };
    if (input.headers) init.headers = input.headers;
    if (input.body !== undefined) init.body = input.body;

    const { response, settlement } = await this.client().fetch(input.url, init);
    const text = await response.text();
    const truncated = Buffer.byteLength(text, 'utf8') > MAX_BODY_BYTES;
    return {
      status: response.status,
      body: truncated ? text.slice(0, MAX_BODY_BYTES) : text,
      truncated,
      ...(settlement ? { settlement } : {}),
    };
  }
}
