/**
 * tests/http_tracing.test.ts
 *
 * Outbound HTTP trace propagation (#1021). Webhook, x402 and anchor requests
 * go through backend/utils/http.ts, which must:
 *   - send a W3C `traceparent` for a client span in the caller's trace, and
 *   - record only host, method, status and duration on that span.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { context, propagation, SpanStatusCode, trace } from '@opentelemetry/api';
import { node, tracing } from '@opentelemetry/sdk-node';
import { HTTP_SPAN_ATTR, traceHeaders, tracedFetch, tracedHttpCall } from '../backend/utils/http';

const exporter = new tracing.InMemorySpanExporter();
const provider = new node.NodeTracerProvider({
  spanProcessors: [new tracing.SimpleSpanProcessor(exporter)],
});

const TRACEPARENT = /^00-([0-9a-f]{32})-([0-9a-f]{16})-01$/;

beforeAll(() => provider.register());
afterAll(async () => {
  await provider.shutdown();
  trace.disable();
  propagation.disable();
  context.disable();
});
beforeEach(() => exporter.reset());

/** Run `fn` with a fresh parent span active and return that span. */
async function inParentSpan(fn: () => Promise<unknown>): Promise<{ traceId: string }> {
  const parent = trace.getTracer('test').startSpan('agent.executeTask');
  try {
    await context.with(trace.setSpan(context.active(), parent), fn);
  } finally {
    parent.end();
  }
  return { traceId: parent.spanContext().traceId };
}

function httpSpan(name: string) {
  const span = exporter.getFinishedSpans().find((s) => s.name === name);
  if (!span) throw new Error(`no span named ${name}`);
  return span;
}

describe('traceHeaders', () => {
  it('is empty when no span is active', () => {
    expect(traceHeaders()).toEqual({});
  });
});

describe('tracedFetch', () => {
  it('sends a traceparent for its own client span inside the active trace', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 201 }));

    const { traceId } = await inParentSpan(() =>
      tracedFetch('https://anchor.example.com/sep31/transactions?account=GSECRETACCOUNT', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const headers = fetchMock.mock.calls[0]![1]!.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    const match = headers.traceparent!.match(TRACEPARENT);
    expect(match).not.toBeNull();

    const span = httpSpan('HTTP POST anchor.example.com');
    expect(match![1]).toBe(traceId);
    expect(span.spanContext().traceId).toBe(traceId);
    expect(match![2]).toBe(span.spanContext().spanId);
    expect(span.attributes).toMatchObject({
      [HTTP_SPAN_ATTR.HOST]: 'anchor.example.com',
      [HTTP_SPAN_ATTR.METHOD]: 'POST',
      [HTTP_SPAN_ATTR.STATUS]: 201,
    });
    expect(typeof span.attributes[HTTP_SPAN_ATTR.DURATION_MS]).toBe('number');
    // The path and query string can hold account IDs and tokens.
    expect(JSON.stringify(span.attributes)).not.toContain('GSECRETACCOUNT');
    expect(JSON.stringify(span.attributes)).not.toContain('sep31');
  });

  it('adds the traceparent to a Headers instance', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('ok'));

    await inParentSpan(() =>
      tracedFetch('https://facilitator.example.com/verify', {
        headers: new Headers({ Authorization: 'Bearer x' }),
      })
    );

    const headers = fetchMock.mock.calls[0]![1]!.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer x');
    expect(headers.get('traceparent')).toMatch(TRACEPARENT);
  });

  it('marks the span as failed and rethrows when the request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      inParentSpan(() => tracedFetch('https://anchor.example.com/auth'))
    ).rejects.toThrow('fetch failed');

    const span = httpSpan('HTTP GET anchor.example.com');
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
  });
});

describe('tracedHttpCall', () => {
  it('hands the traceparent to an axios-style call and records its error status', async () => {
    let sent: Record<string, string> = {};
    const failure = Object.assign(new Error('Request failed with status code 503'), {
      response: { status: 503 },
    });

    await expect(
      inParentSpan(() =>
        tracedHttpCall(
          'post',
          'https://hooks.example.com/nodal',
          async (headers) => {
            sent = headers;
            throw failure;
          },
          () => undefined
        )
      )
    ).rejects.toBe(failure);

    expect(sent.traceparent).toMatch(TRACEPARENT);
    const span = httpSpan('HTTP POST hooks.example.com');
    expect(span.attributes[HTTP_SPAN_ATTR.STATUS]).toBe(503);
    expect(span.status.code).toBe(SpanStatusCode.ERROR);
  });
});
