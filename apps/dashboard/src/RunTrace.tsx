import { useEffect, useState } from 'react';
import axios from 'axios';

interface TraceEntry {
  at: string;
  event: string;
  taskType?: string;
  success?: boolean;
  error?: string;
  approvalId?: string;
  txHash?: string;
  ledger?: number;
  attempt?: number;
}

const LABELS: Record<string, string> = {
  'task:queued': 'Queued',
  'task:started': 'Started',
  'task:held': 'Held for approval',
  'task:retry': 'Retrying',
  'tx:submitted': 'Transaction submitted',
  'tx:confirmed': 'Transaction confirmed',
  'task:complete': 'Completed',
  'task:failed': 'Failed',
};

/**
 * Timeline of one run, looked up by correlation id or approval id. Shows the
 * guardrail outcome (held, failed with reason), approvals and transactions in
 * order. Runs from plans, MCP calls and triggers all share a correlation id.
 */
export default function RunTrace({
  apiUrl,
  token,
  traceId,
  onClose,
}: {
  apiUrl: string;
  token: string;
  traceId: string;
  onClose: () => void;
}) {
  const [entries, setEntries] = useState<TraceEntry[] | null>(null);
  const [correlationId, setCorrelationId] = useState(traceId);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    setError('');
    axios
      .get(`${apiUrl}/traces/${encodeURIComponent(traceId)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      .then((res) => {
        if (cancelled) return;
        setEntries(res.data.entries);
        setCorrelationId(res.data.correlationId);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.response?.status === 404 ? 'No trace found. Traces are kept in memory and reset on restart.' : 'Could not load the trace.');
      });
    return () => {
      cancelled = true;
    };
  }, [apiUrl, token, traceId]);

  return (
    <div className="card card-full" aria-label="Run trace">
      <h2>Run trace</h2>
      <p className="empty-state">Correlation id: {correlationId}</p>
      <button type="button" onClick={onClose}>Close</button>
      {error && <p role="alert">{error}</p>}
      {entries && (
        <ol>
          {entries.map((e, i) => (
            <li key={i}>
              <strong>{LABELS[e.event] ?? e.event}</strong>
              {e.taskType ? ` (${e.taskType})` : ''} <small>{new Date(e.at).toLocaleTimeString()}</small>
              {e.attempt ? ` attempt ${e.attempt}` : ''}
              {e.error ? <div role="note">Reason: {e.error}</div> : null}
              {e.approvalId ? <div>Approval {e.approvalId}</div> : null}
              {e.txHash ? <div>Transaction {e.txHash}{e.ledger ? ` (ledger ${e.ledger})` : ''}</div> : null}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
