import { useState, useEffect } from 'react';
import type React from 'react';
import axios from 'axios';
import { SellerAnalytics } from './SellerAnalytics';
import './App.css';
import { enablePush, clearOfflineData } from './pwa';
import RunTrace from './RunTrace';

interface CategoryUsage {
  category: string;
  spent: string;
  limit: string | null;
  windowMs: number;
  percentUsed: number | null;
}

interface SpendingStatus {
  total: number;
  limit: number;
  percentUsed: number;
  windowMs: number;
  categories?: CategoryUsage[];
}

interface TreasuryAgent {
  agentId: string;
  name: string;
  paused: boolean;
  limits: Record<string, string>;
  spent: Record<string, string>;
  windowMs: number;
}

interface Approval {
  id: string;
  taskType: string;
  amount: string;
  status: string;
  createdAt: number;
  expiresAt: number;
}

interface TaskResult {
  correlationId?: string;
  timestamp: string;
  taskType: string;
  success: boolean;
  error?: string;
  data?: unknown;
  /** Block-explorer link for the task's transaction, set by the agent when it has one. */
  explorerUrl?: string;
}

/** Only http(s) links are rendered, so a tampered result cannot inject a javascript: URL. */
function safeExplorerUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

// The admin token can pause the agent and approve payments, so it is never
// persisted to localStorage (readable by any script on this origin) or put
// in a URL (#965). It lives in sessionStorage by default — cleared when the
// tab closes — and only moves to localStorage if the user explicitly opts
// into "remember this token on this device".
function loadStoredToken(): string {
  if (localStorage.getItem('nodal_remember_token') === 'true') {
    return localStorage.getItem('nodal_api_token') || '';
  }
  return sessionStorage.getItem('nodal_api_token') || '';
}

function App() {
  const [apiToken, setApiToken] = useState(loadStoredToken);
  const [rememberToken, setRememberToken] = useState(
    () => localStorage.getItem('nodal_remember_token') === 'true'
  );
  const [apiUrl, setApiUrl] = useState(() => localStorage.getItem('nodal_api_url') || 'http://localhost:3000');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [spending, setSpending] = useState<SpendingStatus | null>(null);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [traceId, setTraceId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<TaskResult[]>([]);
  const [treasuryAgents, setTreasuryAgents] = useState<TreasuryAgent[]>([]);
  const [paused, setPaused] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    isAuthenticated ? 'connecting' : 'disconnected'
  );
  const [activeTab, setActiveTab] = useState<'overview' | 'analytics'>('overview');
  const [error, setError] = useState<string | null>(null);

  // Persist settings. apiUrl isn't sensitive, so it always goes to
  // localStorage. apiToken goes to sessionStorage by default, and only to
  // localStorage (surviving browser restarts) when rememberToken is set —
  // and is removed from whichever store is no longer the active one, so
  // toggling "remember" off actually stops persisting it (#965).
  useEffect(() => {
    localStorage.setItem('nodal_api_url', apiUrl);
    localStorage.setItem('nodal_remember_token', String(rememberToken));
    if (rememberToken) {
      localStorage.setItem('nodal_api_token', apiToken);
      sessionStorage.removeItem('nodal_api_token');
    } else {
      sessionStorage.setItem('nodal_api_token', apiToken);
      localStorage.removeItem('nodal_api_token');
    }
  }, [apiToken, apiUrl, rememberToken]);

  // Fetch initial data
  const fetchInitialData = async () => {
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      
      // Fetch spending
      const spendingRes = await axios.get(`${apiUrl}/spending`, { headers });
      setSpending(spendingRes.data);

      // Fetch approvals
      const approvalsRes = await axios.get(`${apiUrl}/approvals`, { headers });
      setApprovals(approvalsRes.data.approvals || []);

      // Fetch task history
      const statusRes = await axios.get(`${apiUrl}/status?limit=20`, { headers });
      setTasks(statusRes.data.results || []);

      // Fetch treasury agents (if configured)
      try {
        const treasuryRes = await axios.get(`${apiUrl}/treasury/agents`, { headers });
        setTreasuryAgents(treasuryRes.data.agents || []);
      } catch {
        setTreasuryAgents([]);
      }

      // Fetch paused state
      // Paused state is tracked via SSE, so we don't need to fetch it here

      setIsAuthenticated(true);
      setError(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to connect to API';
      setError(message);
      setIsAuthenticated(false);
    }
  };

  // SSE connection (#965). An EventSource can't set an Authorization header,
  // so the admin token never goes in the URL: each connection attempt first
  // exchanges it for a short-lived, single-use ticket via POST /stream/ticket,
  // then opens the stream with that ticket in the query string instead.
  useEffect(() => {
    if (!isAuthenticated) return;

    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const connect = async () => {
      if (cancelled) return;
      setConnectionStatus('connecting');
      try {
        const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
        const ticketRes = await axios.post(`${apiUrl}/stream/ticket`, {}, { headers });
        if (cancelled) return;

        const es = new EventSource(
          `${apiUrl}/stream?ticket=${encodeURIComponent(ticketRes.data.ticket)}`
        );
        eventSource = es;

        es.onopen = () => {
          setConnectionStatus('connected');
          setError(null);
        };

        // A ticket is single-use: the browser's own silent retry would reuse
        // this URL with an already-spent ticket and fail forever. Close it
        // and get a fresh ticket instead.
        es.onerror = () => {
          setConnectionStatus('disconnected');
          setError('SSE connection lost');
          es.close();
          if (!cancelled) reconnectTimer = setTimeout(connect, 3000);
        };

        es.addEventListener('initial', (e) => {
          const data = JSON.parse(e.data);
          setSpending(data.spending);
          setApprovals(data.approvals || []);
          setPaused(data.paused);
        });

        es.addEventListener('spending', (e) => {
          const data = JSON.parse(e.data);
          setSpending(data);
        });

        es.addEventListener('approvals', (e) => {
          const data = JSON.parse(e.data);
          setApprovals(data.approvals || []);
        });

        es.addEventListener('pause', (e) => {
          const data = JSON.parse(e.data);
          setPaused(data.paused);
        });

        es.addEventListener('task_result', (e) => {
          const data = JSON.parse(e.data);
          setTasks((prev) => [{ ...data.result, timestamp: data.timestamp }, ...prev].slice(0, 50));
        });

        es.addEventListener('heartbeat', () => {
          setConnectionStatus('connected');
        });
      } catch {
        setConnectionStatus('disconnected');
        setError('Failed to obtain a stream ticket');
        if (!cancelled) reconnectTimer = setTimeout(connect, 3000);
      }
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      eventSource?.close();
    };
  }, [isAuthenticated, apiUrl, apiToken]);

  // Manual refresh
  const handleRefresh = () => {
    fetchInitialData();
  };

  // Pause/Resume agent
  const togglePause = async () => {
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      const endpoint = paused ? '/admin/resume' : '/admin/pause';
      await axios.post(`${apiUrl}${endpoint}`, {}, { headers });
      // State will update via SSE
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle pause state');
    }
  };

  // Pause/Resume individual treasury agent (#1154)
  const toggleAgentPause = async (agentId: string, currentlyPaused: boolean) => {
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      const action = currentlyPaused ? 'resume' : 'pause';
      await axios.post(
        `${apiUrl}/treasury/agents/${encodeURIComponent(agentId)}/${action}`,
        {},
        { headers }
      );
      setTreasuryAgents((prev) =>
        prev.map((a) => (a.agentId === agentId ? { ...a, paused: !currentlyPaused } : a))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle agent pause state');
    }
  };

  // Download signed payment receipt (#1147)
  const downloadReceipt = async (receiptId: string, format: 'json' | 'pdf') => {
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      const ext = format === 'pdf' ? '.pdf' : '.json';
      const res = await axios.get(`${apiUrl}/receipts/${encodeURIComponent(receiptId)}${ext}`, {
        headers,
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `receipt-${receiptId}${ext}`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to download receipt');
    }
  };

  // Approve/Deny approval
  const handleApproval = async (id: string, decision: 'approve' | 'deny') => {
    // One tap on a phone is easy to mis-hit: ask before anything moves.
    const item = approvals.find((x) => x.id === id);
    const what = item ? `${item.taskType} ${item.amount}` : 'this payment';
    if (!window.confirm(`${decision === 'approve' ? 'Approve' : 'Deny'} ${what}?`)) return;
    try {
      const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
      await axios.post(`${apiUrl}/approvals/${id}`, { decision }, { headers });
      // Refresh approvals
      const approvalsRes = await axios.get(`${apiUrl}/approvals`, { headers });
      setApprovals(approvalsRes.data.approvals || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process approval');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="container">
        <div className="auth-form">
          <h1>Nodal AI Dashboard</h1>
          <p>Enter your API credentials to connect</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchInitialData();
            }}
          >
            <div className="form-group">
              <label htmlFor="apiUrl">API URL</label>
              <input
                id="apiUrl"
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="http://localhost:3000"
              />
            </div>
            <div className="form-group">
              <label htmlFor="apiToken">API Token</label>
              <input
                id="apiToken"
                type="password"
                value={apiToken}
                onChange={(e) => setApiToken(e.target.value)}
                placeholder="Enter your ADMIN_API_TOKEN"
              />
            </div>
            <div className="form-group form-group-checkbox">
              <label htmlFor="rememberToken">
                <input
                  id="rememberToken"
                  type="checkbox"
                  checked={rememberToken}
                  onChange={(e) => setRememberToken(e.target.checked)}
                />
                Remember this token on this device
              </label>
            </div>
            {error && <div className="error">{error}</div>}
            <button type="submit" className="btn btn-primary">
              Connect
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <header className="header">
        <h1>Nodal AI Dashboard</h1>
        <div className="header-controls">
          <div className={`connection-status ${connectionStatus}`}>
            {connectionStatus === 'connected' && '● Connected'}
            {connectionStatus === 'connecting' && '○ Connecting...'}
            {connectionStatus === 'disconnected' && '● Disconnected'}
          </div>
          <button onClick={handleRefresh} className="btn btn-secondary">
            Refresh
          </button>
          <button
            onClick={() => {
              setIsAuthenticated(false);
              setConnectionStatus('disconnected');
            }}
            className="btn btn-secondary"
          >
            Disconnect
          </button>
        </div>
      </header>

      {error && <div className="error">{error}</div>}

      <nav className="dashboard-tabs" aria-label="Dashboard sections">
        <button
          className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          Overview
        </button>
        <button
          className={`tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          Seller Analytics
        </button>
      </nav>

      {activeTab === 'analytics' ? (
        <SellerAnalytics apiUrl={apiUrl} apiToken={apiToken} />
      ) : (
      <div className="dashboard-grid">
        {/* Spending Gauge */}
        <div className="card">
          <h2>Spending</h2>
          {spending && (
            <div className="spending-gauge">
              <div className="gauge-container">
                <div
                  className="gauge-fill"
                  style={{
                    width: `${Math.min(spending.percentUsed, 100)}%`,
                    backgroundColor: spending.percentUsed > 80 ? '#ef4444' : spending.percentUsed > 50 ? '#f59e0b' : '#10b981',
                  }}
                />
              </div>
              <div className="gauge-value">
                <span className="gauge-current">{spending.total.toFixed(2)}</span>
                <span className="gauge-separator">/</span>
                <span className="gauge-limit">{spending.limit}</span>
              </div>
              <div className="gauge-percent">{spending.percentUsed.toFixed(1)}%</div>
              {spending.categories && spending.categories.length > 0 && (
                <div className="category-breakdown" style={{ marginTop: '1rem' }}>
                  <h3 style={{ fontSize: '0.9rem', marginBottom: '0.5rem' }}>By Category</h3>
                  {spending.categories.map((cat) => (
                    <div
                      key={cat.category}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '0.85rem',
                        padding: '0.2rem 0',
                      }}
                    >
                      <span>{cat.category}</span>
                      <span>
                        {cat.spent}
                        {cat.limit ? ` / ${cat.limit}` : ''}
                        {cat.percentUsed !== null ? ` (${cat.percentUsed.toFixed(1)}%)` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Pause Button */}
        <div className="card">
          <h2>Agent Control</h2>
          <div className="pause-control">
            <div className={`pause-status ${paused ? 'paused' : 'running'}`}>
              {paused ? '⏸ Paused' : '▶ Running'}
            </div>
            <button
              onClick={togglePause}
              className={`btn ${paused ? 'btn-success' : 'btn-danger'}`}
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        </div>

        {/* Treasury Agents (#1154) */}
        {treasuryAgents.length > 0 && (
          <div className="card card-full">
            <h2>Treasury Agents ({treasuryAgents.length})</h2>
            <div className="approvals-list">
              {treasuryAgents.map((agent) => (
                <div key={agent.agentId} className="approval-item">
                  <div className="approval-info">
                    <div className="approval-type">
                      {agent.name} ({agent.agentId})
                    </div>
                    <div className="approval-amount">
                      {Object.entries(agent.limits)
                        .map(([asset, lim]) => `${asset}: ${agent.spent[asset] ?? '0'} / ${lim}`)
                        .join(' · ')}
                    </div>
                    <div className="approval-time">{agent.paused ? 'Paused' : 'Running'}</div>
                  </div>
                  <div className="approval-actions">
                    <button
                      onClick={() => toggleAgentPause(agent.agentId, agent.paused)}
                      className={`btn btn-sm ${agent.paused ? 'btn-success' : 'btn-danger'}`}
                    >
                      {agent.paused ? 'Resume' : 'Pause'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Pending Approvals */}
        <div className="card card-full">
          <h2>Pending Approvals ({approvals.length})</h2>
          <button
            type="button"
            onClick={() =>
              enablePush(apiUrl, apiToken)
                .then(() => setError(''))
                .catch((e) => setError(e instanceof Error ? e.message : 'Could not enable notifications'))
            }
          >
            Notify me of new approvals
          </button>
          {approvals.length === 0 ? (
            <p className="empty-state">No pending approvals</p>
          ) : (
            <div className="approvals-list">
              {approvals.map((approval) => (
                <div key={approval.id} className="approval-item">
                  <div className="approval-info">
                    <div className="approval-type">{approval.taskType}</div>
                    <div className="approval-amount">{approval.amount}</div>
                    <div className="approval-time">
                      {new Date(approval.createdAt).toLocaleString()}
                    </div>
                  </div>
                  <div className="approval-actions">
                    <button
                      onClick={() => handleApproval(approval.id, 'approve')}
                      className="btn btn-success btn-sm"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleApproval(approval.id, 'deny')}
                      className="btn btn-danger btn-sm"
                    >
                      Deny
                    </button>
                    <button onClick={() => setTraceId(approval.id)} className="btn btn-sm">
                      Trace
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {traceId && (
          <RunTrace apiUrl={apiUrl} token={apiToken} traceId={traceId} onClose={() => setTraceId(null)} />
        )}

        {/* Task History */}
        <div className="card card-full">
          <h2>Task History</h2>
          {tasks.length === 0 ? (
            <p className="empty-state">No task history</p>
          ) : (
            <div className="tasks-list">
              {tasks.map((task, index) => {
                const explorerUrl = safeExplorerUrl(task.explorerUrl);
                const openExplorer = () => {
                  if (explorerUrl) window.open(explorerUrl, '_blank', 'noopener,noreferrer');
                };
                return (
                  <div
                    key={index}
                    className={`task-item ${task.success ? 'success' : 'failure'}${explorerUrl ? ' clickable' : ''}`}
                    {...(explorerUrl
                      ? {
                          role: 'link',
                          tabIndex: 0,
                          title: 'View transaction on block explorer',
                          onClick: openExplorer,
                          onKeyDown: (e: React.KeyboardEvent) => {
                            if (e.key === 'Enter') openExplorer();
                          },
                        }
                      : {})}
                  >
                    <div className="task-info">
                      <div className="task-type">{task.taskType}</div>
                      <div className="task-time">{new Date(task.timestamp).toLocaleString()}</div>
                    </div>
                    <div className={`task-status ${task.success ? 'success' : 'failure'}`}>
                      {task.success ? '✓ Success' : '✗ Failed'}
                    </div>
                    {explorerUrl && (
                      <a
                        className="task-explorer-link"
                        href={explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                      >
                        View on explorer ↗
                      </a>
                    )}
                    {task.error && <div className="task-error">{task.error}</div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

export default App;
