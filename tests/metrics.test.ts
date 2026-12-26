/**
 * tests/metrics.test.ts
 *
 * #1020 — MCP, planner, trigger, x402 and MPP metrics are registered on the
 * Nodal registry and exported in Prometheus text format.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  metricsRegistry,
  renderMetrics,
  mcpCallsTotal,
  plansTotal,
  triggerFiresTotal,
  x402PaymentsTotal,
  mppChannels,
  recordMppChannelTransition,
} from '../backend/metrics';

async function valueOf(
  metric: { get(): Promise<{ values: { value: number; labels: object }[] }> },
  labels: Record<string, string>
): Promise<number> {
  const { values } = await metric.get();
  return values.find((v) => JSON.stringify(v.labels) === JSON.stringify(labels))?.value ?? 0;
}

beforeEach(() => {
  metricsRegistry.resetMetrics();
});

describe('entry-point metrics (#1020)', () => {
  it('exports every new metric with its labels', async () => {
    mcpCallsTotal.inc({ tool: 'balance_check', result: 'success' });
    plansTotal.inc({ status: 'generated' });
    triggerFiresTotal.inc({ source: 'payment', result: 'failure' });
    x402PaymentsTotal.inc({ result: 'settled' });
    recordMppChannelTransition(null, 'Active');

    const text = await renderMetrics();

    expect(text).toContain('nodal_mcp_calls_total{tool="balance_check",result="success"} 1');
    expect(text).toContain('nodal_plans_total{status="generated"} 1');
    expect(text).toContain('nodal_trigger_fires_total{source="payment",result="failure"} 1');
    expect(text).toContain('nodal_x402_payments_total{result="settled"} 1');
    expect(text).toContain('nodal_mpp_channels{status="Active"} 1');
  });

  it('counts x402 payments by settlement result', async () => {
    x402PaymentsTotal.inc({ result: 'settled' });
    x402PaymentsTotal.inc({ result: 'settled' });
    x402PaymentsTotal.inc({ result: 'failed' });

    expect(await valueOf(x402PaymentsTotal, { result: 'settled' })).toBe(2);
    expect(await valueOf(x402PaymentsTotal, { result: 'failed' })).toBe(1);
  });

  it('moves MPP channels between status series', async () => {
    recordMppChannelTransition(null, 'Active');
    recordMppChannelTransition(null, 'Active');
    recordMppChannelTransition('Active', 'Closed');
    recordMppChannelTransition('Active', 'Expired');
    // A no-op transition leaves the gauge unchanged.
    recordMppChannelTransition('Closed', 'Closed');

    expect(await valueOf(mppChannels, { status: 'Active' })).toBe(0);
    expect(await valueOf(mppChannels, { status: 'Closed' })).toBe(1);
    expect(await valueOf(mppChannels, { status: 'Expired' })).toBe(1);
  });
});
