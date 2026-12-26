import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';

export interface SellerAnalyticsSummary {
  totalRevenue: string;
  totalRevenueStroops: string;
  totalRefunded: string;
  totalRefundedStroops: string;
  netRevenue: string;
  netRevenueStroops: string;
  settledCount: number;
  failedCount: number;
  refundCount: number;
  uniquePayers: number;
  assetCode: string;
}

export interface EarningsBucket {
  period: string;
  revenue: string;
  refunded: string;
  netRevenue: string;
  count: number;
  failedCount: number;
}

export interface RouteEarnings {
  route: string;
  method: string;
  revenue: string;
  refunded: string;
  netRevenue: string;
  count: number;
  failedCount: number;
}

export interface PayerSummary {
  payer: string;
  totalPaid: string;
  refunded: string;
  netPaid: string;
  count: number;
  lastPaymentAt: string;
}

export interface FailedPaymentRow {
  id: string;
  route: string;
  method: string;
  payer: string;
  amount: string;
  assetCode: string;
  error?: string;
  createdAt: string;
}

export interface RefundRow {
  id: string;
  paymentId: string;
  payer: string;
  amount: string;
  assetCode: string;
  txHash: string;
  reason?: string;
  createdAt: string;
}

export interface SellerAnalyticsReport {
  summary: SellerAnalyticsSummary;
  earningsOverTime: EarningsBucket[];
  topRoutes: RouteEarnings[];
  topPayers: PayerSummary[];
  failures: FailedPaymentRow[];
  refunds: RefundRow[];
}

export const SEEDED_SELLER_ANALYTICS: SellerAnalyticsReport = {
  summary: {
    totalRevenue: '42.8500000',
    totalRevenueStroops: '428500000',
    totalRefunded: '1.5000000',
    totalRefundedStroops: '15000000',
    netRevenue: '41.3500000',
    netRevenueStroops: '413500000',
    settledCount: 184,
    failedCount: 7,
    refundCount: 2,
    uniquePayers: 19,
    assetCode: 'USDC',
  },
  earningsOverTime: [
    { period: '2026-12-12', revenue: '4.2000000', refunded: '0.0000000', netRevenue: '4.2000000', count: 21, failedCount: 1 },
    { period: '2026-12-13', revenue: '6.1500000', refunded: '0.5000000', netRevenue: '5.6500000', count: 29, failedCount: 1 },
    { period: '2026-12-14', revenue: '5.8000000', refunded: '0.0000000', netRevenue: '5.8000000', count: 24, failedCount: 0 },
    { period: '2026-12-15', revenue: '7.4000000', refunded: '0.0000000', netRevenue: '7.4000000', count: 31, failedCount: 2 },
    { period: '2026-12-16', revenue: '6.9000000', refunded: '1.0000000', netRevenue: '5.9000000', count: 28, failedCount: 1 },
    { period: '2026-12-17', revenue: '5.6000000', refunded: '0.0000000', netRevenue: '5.6000000', count: 23, failedCount: 1 },
    { period: '2026-12-18', revenue: '6.8000000', refunded: '0.0000000', netRevenue: '6.8000000', count: 28, failedCount: 1 },
  ],
  topRoutes: [
    { route: '/api/v1/generate', method: 'POST', revenue: '22.4000000', refunded: '1.0000000', netRevenue: '21.4000000', count: 84, failedCount: 3 },
    { route: '/api/v1/embeddings', method: 'POST', revenue: '11.2500000', refunded: '0.5000000', netRevenue: '10.7500000', count: 55, failedCount: 2 },
    { route: '/api/v1/market-feed', method: 'GET', revenue: '6.2000000', refunded: '0.0000000', netRevenue: '6.2000000', count: 31, failedCount: 1 },
    { route: '/api/v1/summarize', method: 'POST', revenue: '3.0000000', refunded: '0.0000000', netRevenue: '3.0000000', count: 14, failedCount: 1 },
  ],
  topPayers: [
    { payer: 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7', totalPaid: '14.5000000', refunded: '1.0000000', netPaid: '13.5000000', count: 58, lastPaymentAt: '2026-12-18T21:10:00.000Z' },
    { payer: 'GBDEVU63Y6NTHJQQZIKVTC23NWLQVP3WJ2RI2OTSJTNYOIGICST6DUXR', totalPaid: '9.8500000', refunded: '0.5000000', netPaid: '9.3500000', count: 42, lastPaymentAt: '2026-12-18T19:45:00.000Z' },
    { payer: 'GCKFBEIYV2U22IO2BJ4KVJOIP7XPWQGQFKKWXR6DOSJBV7STMAQSMTGG', totalPaid: '7.2000000', refunded: '0.0000000', netPaid: '7.2000000', count: 31, lastPaymentAt: '2026-12-18T18:12:00.000Z' },
  ],
  failures: [
    { id: 'pay_fail_1', route: '/api/v1/generate', method: 'POST', payer: 'GD5DJQDDBKGAYNEAXU562HYGOOSYAEOO6AS53PZXBOZGCP5M2OPGMZV3', amount: '0.2500000', assetCode: 'USDC', error: 'Payment verification/settlement rejected (HTTP 402)', createdAt: '2026-12-18T20:05:00.000Z' },
    { id: 'pay_fail_2', route: '/api/v1/embeddings', method: 'POST', payer: 'GCKFBEIYV2U22IO2BJ4KVJOIP7XPWQGQFKKWXR6DOSJBV7STMAQSMTGG', amount: '0.2000000', assetCode: 'USDC', error: 'Expired authorization signature', createdAt: '2026-12-17T14:22:00.000Z' },
  ],
  refunds: [
    { id: 'ref_seed_1', paymentId: 'pay_orig_101', payer: 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7', amount: '1.0000000', assetCode: 'USDC', txHash: 'a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890', reason: 'Upstream model timeout', createdAt: '2026-12-16T16:30:00.000Z' },
    { id: 'ref_seed_2', paymentId: 'pay_orig_089', payer: 'GBDEVU63Y6NTHJQQZIKVTC23NWLQVP3WJ2RI2OTSJTNYOIGICST6DUXR', amount: '0.5000000', assetCode: 'USDC', txHash: 'f0e1d2c3b4a59687f0e1d2c3b4a59687f0e1d2c3b4a59687f0e1d2c3b4a59687', reason: 'Partial refund for truncated response', createdAt: '2026-12-13T11:15:00.000Z' },
  ],
};

function shortAddress(addr: string): string {
  if (!addr || addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-6)}`;
}

function formatAmount(val: string, asset: string): string {
  const num = Number(val);
  if (!Number.isFinite(num)) return `${val} ${asset}`;
  return `${num.toFixed(4).replace(/\.?0+$/, (m) => (m.startsWith('.') ? '' : m))} ${asset}`;
}

interface SellerAnalyticsProps {
  apiUrl: string;
  apiToken: string;
}

export function SellerAnalytics({ apiUrl, apiToken }: SellerAnalyticsProps) {
  const [report, setReport] = useState<SellerAnalyticsReport | null>(null);
  const [bucket, setBucket] = useState<'day' | 'hour'>('day');
  const [useSeeded, setUseSeeded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAnalytics = useCallback(async () => {
    if (useSeeded) {
      setReport(SEEDED_SELLER_ANALYTICS);
      setError(null);
      return;
    }
    setLoading(true);
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      const res = await axios.get<SellerAnalyticsReport>(
        `${apiUrl}/seller/analytics?bucket=${bucket}`,
        { headers }
      );
      setReport(res.data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load seller analytics');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, apiToken, bucket, useSeeded]);

  useEffect(() => {
    void fetchAnalytics();
  }, [fetchAnalytics]);

  const handleExportCsv = async () => {
    if (useSeeded && report) {
      const rows = [
        'period,revenue,refunded,netRevenue,settledCount,failedCount',
        ...report.earningsOverTime.map(
          (b) => `${b.period},${b.revenue},${b.refunded},${b.netRevenue},${b.count},${b.failedCount}`
        ),
      ].join('\n');
      const blob = new Blob([rows], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'seller-analytics.csv';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      const res = await axios.get<string>(`${apiUrl}/seller/analytics/csv`, {
        headers,
        responseType: 'text',
      });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'seller-analytics.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export CSV');
    }
  };

  const data = report ?? {
    summary: {
      totalRevenue: '0.0000000',
      totalRevenueStroops: '0',
      totalRefunded: '0.0000000',
      totalRefundedStroops: '0',
      netRevenue: '0.0000000',
      netRevenueStroops: '0',
      settledCount: 0,
      failedCount: 0,
      refundCount: 0,
      uniquePayers: 0,
      assetCode: 'USDC',
    },
    earningsOverTime: [],
    topRoutes: [],
    topPayers: [],
    failures: [],
    refunds: [],
  };

  const asset = data.summary.assetCode || 'USDC';
  const maxBucketRev = Math.max(
    1,
    ...data.earningsOverTime.map((b) => Math.max(Number(b.revenue) || 0, Number(b.refunded) || 0))
  );
  const maxRouteRev = Math.max(1, ...data.topRoutes.map((r) => Number(r.revenue) || 0));

  return (
    <div className="analytics-container">
      <div className="analytics-toolbar">
        <div className="analytics-toolbar-left">
          <button
            className={`btn btn-sm ${bucket === 'day' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setBucket('day')}
          >
            Daily
          </button>
          <button
            className={`btn btn-sm ${bucket === 'hour' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setBucket('hour')}
          >
            Hourly
          </button>
          <label className="seeded-toggle">
            <input
              type="checkbox"
              checked={useSeeded}
              onChange={(e) => setUseSeeded(e.target.checked)}
            />
            Preview seeded data
          </label>
        </div>
        <div className="analytics-toolbar-right">
          <button onClick={() => void fetchAnalytics()} className="btn btn-secondary btn-sm">
            {loading ? 'Loading...' : 'Refresh Analytics'}
          </button>
          <button onClick={() => void handleExportCsv()} className="btn btn-primary btn-sm">
            Export CSV
          </button>
        </div>
      </div>

      {error && <div className="error">{error}</div>}

      {/* KPI Summary Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Gross Revenue</div>
          <div className="kpi-value kpi-primary">{formatAmount(data.summary.totalRevenue, asset)}</div>
          <div className="kpi-sub">{data.summary.settledCount} settled payments</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Net Revenue</div>
          <div className="kpi-value kpi-success">{formatAmount(data.summary.netRevenue, asset)}</div>
          <div className="kpi-sub">After refunds</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Refunded</div>
          <div className="kpi-value kpi-warning">{formatAmount(data.summary.totalRefunded, asset)}</div>
          <div className="kpi-sub">{data.summary.refundCount} refunds</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Failed Payments</div>
          <div className="kpi-value kpi-danger">{data.summary.failedCount}</div>
          <div className="kpi-sub">{data.summary.uniquePayers} unique payers</div>
        </div>
      </div>

      {/* Earnings Over Time Chart */}
      <div className="card card-full">
        <h2>Earnings Over Time ({asset})</h2>
        {data.earningsOverTime.length === 0 ? (
          <p className="empty-state">No settled payments recorded yet.</p>
        ) : (
          <div className="chart-wrapper">
            <svg
              viewBox="0 0 720 220"
              className="earnings-chart"
              role="img"
              aria-label="Earnings over time chart"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                const y = 180 - t * 150;
                return (
                  <g key={t}>
                    <line x1="48" y1={y} x2="700" y2={y} stroke="#334155" strokeDasharray="3 3" />
                    <text x="42" y={y + 4} textAnchor="end" fill="#94a3b8" fontSize="10">
                      {(maxBucketRev * t).toFixed(2)}
                    </text>
                  </g>
                );
              })}
              {data.earningsOverTime.map((b, idx) => {
                const slotW = (700 - 56) / Math.max(data.earningsOverTime.length, 1);
                const barW = Math.min(32, Math.max(8, slotW * 0.42));
                const cx = 56 + idx * slotW + slotW / 2;
                const revH = ((Number(b.revenue) || 0) / maxBucketRev) * 150;
                const refH = ((Number(b.refunded) || 0) / maxBucketRev) * 150;
                return (
                  <g key={b.period}>
                    <rect
                      x={cx - barW}
                      y={180 - revH}
                      width={barW}
                      height={Math.max(revH, 1)}
                      rx="3"
                      fill="#6366f1"
                    >
                      <title>{`${b.period}: ${b.revenue} ${asset} (${b.count} settled)`}</title>
                    </rect>
                    {refH > 0 && (
                      <rect
                        x={cx + 2}
                        y={180 - refH}
                        width={Math.max(barW * 0.6, 6)}
                        height={Math.max(refH, 1)}
                        rx="3"
                        fill="#f59e0b"
                      >
                        <title>{`${b.period}: ${b.refunded} ${asset} refunded`}</title>
                      </rect>
                    )}
                    <text x={cx} y="198" textAnchor="middle" fill="#94a3b8" fontSize="10">
                      {b.period.slice(-5)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="chart-legend">
              <span><i className="legend-dot legend-revenue" /> Revenue</span>
              <span><i className="legend-dot legend-refund" /> Refunded</span>
            </div>
          </div>
        )}
      </div>

      {/* Top Routes & Top Payers */}
      <div className="dashboard-grid">
        <div className="card">
          <h2>Top Routes</h2>
          {data.topRoutes.length === 0 ? (
            <p className="empty-state">No route earnings recorded yet.</p>
          ) : (
            <div className="routes-list">
              {data.topRoutes.map((r) => {
                const pct = Math.min(100, ((Number(r.revenue) || 0) / maxRouteRev) * 100);
                return (
                  <div key={`${r.method}-${r.route}`} className="route-row">
                    <div className="route-header">
                      <span className="route-name">
                        <span className="method-badge">{r.method}</span> {r.route}
                      </span>
                      <span className="route-revenue">{formatAmount(r.revenue, asset)}</span>
                    </div>
                    <div className="route-bar-bg">
                      <div className="route-bar-fill" style={{ width: `${pct}%` }} />
                    </div>
                    <div className="route-meta">
                      <span>{r.count} settled</span>
                      <span>{r.failedCount} failed</span>
                      <span>{formatAmount(r.refunded, asset)} refunded</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          <h2>Top Payers</h2>
          {data.topPayers.length === 0 ? (
            <p className="empty-state">No payers recorded yet.</p>
          ) : (
            <div className="table-scroll">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Payer</th>
                    <th>Calls</th>
                    <th>Total Paid</th>
                    <th>Refunded</th>
                  </tr>
                </thead>
                <tbody>
                  {data.topPayers.map((p) => (
                    <tr key={p.payer}>
                      <td title={p.payer} className="mono">{shortAddress(p.payer)}</td>
                      <td>{p.count}</td>
                      <td>{formatAmount(p.totalPaid, asset)}</td>
                      <td>{formatAmount(p.refunded, asset)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Failures & Refunds */}
      <div className="dashboard-grid">
        <div className="card">
          <h2>Failed Payments ({data.failures.length})</h2>
          {data.failures.length === 0 ? (
            <p className="empty-state">No failed payments.</p>
          ) : (
            <div className="table-scroll">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Route</th>
                    <th>Payer</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {data.failures.map((f) => (
                    <tr key={f.id}>
                      <td>{new Date(f.createdAt).toLocaleString()}</td>
                      <td>{f.method} {f.route}</td>
                      <td title={f.payer} className="mono">{shortAddress(f.payer)}</td>
                      <td className="text-danger">{f.error ?? 'Failed'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h2>Refunds ({data.refunds.length})</h2>
          {data.refunds.length === 0 ? (
            <p className="empty-state">No refunds issued.</p>
          ) : (
            <div className="table-scroll">
              <table className="analytics-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Original Payment</th>
                    <th>Payer</th>
                    <th>Amount</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {data.refunds.map((r) => (
                    <tr key={r.id}>
                      <td>{new Date(r.createdAt).toLocaleString()}</td>
                      <td className="mono" title={r.paymentId}>{shortAddress(r.paymentId)}</td>
                      <td className="mono" title={r.payer}>{shortAddress(r.payer)}</td>
                      <td className="text-warning">{formatAmount(r.amount, r.assetCode)}</td>
                      <td>{r.reason ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
