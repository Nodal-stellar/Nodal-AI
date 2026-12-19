/**
 * backend/utils/http.ts
 *
 * Trace-context propagation for outbound HTTP calls (#1021).
 *
 * Every webhook, x402 and anchor request goes through {@link tracedHttpCall}
 * (or {@link tracedFetch} for fetch-based callers), which:
 *
 *   - opens a client span `HTTP <METHOD> <host>` as a child of the active
 *     task/tool span, so a slow facilitator or anchor shows up in the trace;
 *   - sends the W3C `traceparent` (and `tracestate`) headers for that span, so
 *     the remote service can continue the same trace.
 *
 * Spans carry only the host, method, response status and duration. The path,
 * query string, headers and body are never recorded, since they can hold
 * account IDs, JWTs and API keys.
 *
 * When telemetry is disabled (no OTLP_ENDPOINT) the API is a no-op: no headers
 * are added and the request is made exactly as before.
 */

import { context, propagation, SpanKind, SpanStatusCode, trace } from '@opentelemetry/api';

const tracer = trace.getTracer('stellar-agent-kit');

/** Attribute keys set on outbound HTTP client spans. */
export const HTTP_SPAN_ATTR = {
  HOST: 'server.address',
  METHOD: 'http.request.method',
  STATUS: 'http.response.status_code',
  DURATION_MS: 'nodal.http.duration_ms',
} as const;

/**
 * Headers that carry the active trace context (`traceparent`, and
 * `tracestate` when set). Empty when no span is active or telemetry is off.
 */
export function traceHeaders(): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier;
}

function hostOf(url: string | URL): string {
  try {
    return new URL(url.toString()).host;
  } catch {
    return 'unknown';
  }
}

/** Status code carried by a failed axios/fetch call, if any. */
function errorStatus(err: unknown): number | undefined {
  const status = (err as { response?: { status?: unknown } } | null)?.response?.status;
  return typeof status === 'number' ? status : undefined;
}

/**
 * Run one outbound HTTP call inside a client span.
 *
 * @param method   - HTTP method, for the span name and attributes.
 * @param url      - Request URL; only its host is recorded.
 * @param call     - Performs the request. Receives the trace headers to send,
 *                   generated for this call's span.
 * @param statusOf - Reads the HTTP status from the response.
 */
export async function tracedHttpCall<T>(
  method: string,
  url: string | URL,
  call: (headers: Record<string, string>) => Promise<T>,
  statusOf: (response: T) => number | undefined
): Promise<T> {
  const host = hostOf(url);
  const upperMethod = method.toUpperCase();
  return tracer.startActiveSpan(
    `HTTP ${upperMethod} ${host}`,
    {
      kind: SpanKind.CLIENT,
      attributes: { [HTTP_SPAN_ATTR.HOST]: host, [HTTP_SPAN_ATTR.METHOD]: upperMethod },
    },
    async (span) => {
      const startedAt = Date.now();
      try {
        const response = await call(traceHeaders());
        const status = statusOf(response);
        if (status !== undefined) {
          span.setAttribute(HTTP_SPAN_ATTR.STATUS, status);
          if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
        }
        return response;
      } catch (err) {
        const status = errorStatus(err);
        if (status !== undefined) span.setAttribute(HTTP_SPAN_ATTR.STATUS, status);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: status !== undefined ? `HTTP ${status}` : 'request failed',
        });
        throw err;
      } finally {
        span.setAttribute(HTTP_SPAN_ATTR.DURATION_MS, Date.now() - startedAt);
        span.end();
      }
    }
  );
}

/** Merge trace headers into `headers` without changing their form when there are none. */
function withTraceHeaders(
  headers: RequestInit['headers'],
  extra: Record<string, string>
): NonNullable<RequestInit['headers']> {
  if (headers instanceof Headers) {
    const merged = new Headers(headers);
    for (const [key, value] of Object.entries(extra)) merged.set(key, value);
    return merged;
  }
  if (Array.isArray(headers)) return [...headers, ...Object.entries(extra)];
  return { ...headers, ...extra };
}

/**
 * `fetch` with a client span and trace-context headers. With no active trace
 * context it calls `fetch` with exactly the arguments it was given.
 */
export function tracedFetch(input: string | URL, ...rest: [init?: RequestInit]): Promise<Response> {
  const [init] = rest;
  return tracedHttpCall(
    init?.method ?? 'GET',
    input,
    (headers) => {
      if (Object.keys(headers).length === 0) return globalThis.fetch(input, ...rest);
      return globalThis.fetch(input, {
        ...init,
        headers: withTraceHeaders(init?.headers, headers),
      });
    },
    (response) => response.status
  );
}
