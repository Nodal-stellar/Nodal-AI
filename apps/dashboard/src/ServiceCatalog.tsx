import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';

interface CatalogEntry {
  id: string;
  origin: string;
  routes: string[];
  maxPrice: string;
  dailyCap: number;
  dailyBudget?: string;
  category: string;
  enabled: boolean;
  usedToday: { calls: number; spent: string };
}

const EMPTY = { origin: '', routes: '/*', maxPrice: '', dailyCap: '100', dailyBudget: '', category: 'general' };

/** Manage the x402 service catalog: services the agent may pay without asking. */
export function ServiceCatalog({ apiUrl, apiToken }: { apiUrl: string; apiToken: string }) {
  const [entries, setEntries] = useState<CatalogEntry[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};

  const load = useCallback(async () => {
    try {
      const res = await axios.get(`${apiUrl}/catalog`, { headers });
      setEntries(res.data.entries ?? []);
      setError(null);
    } catch {
      setError('Could not load the service catalog');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiUrl, apiToken]);

  useEffect(() => { void load(); }, [load]);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post(
        `${apiUrl}/catalog`,
        {
          origin: form.origin.trim(),
          routes: form.routes.split(',').map((r) => r.trim()).filter(Boolean),
          maxPrice: form.maxPrice.trim(),
          dailyCap: Number(form.dailyCap),
          ...(form.dailyBudget.trim() ? { dailyBudget: form.dailyBudget.trim() } : {}),
          category: form.category.trim() || 'general',
        },
        { headers }
      );
      setForm(EMPTY);
      await load();
    } catch (err) {
      const issues = axios.isAxiosError(err) ? err.response?.data?.issues : undefined;
      setError(Array.isArray(issues) ? issues.join('; ') : 'Could not add the service');
    }
  };

  const toggle = async (entry: CatalogEntry) => {
    await axios.patch(`${apiUrl}/catalog/${entry.id}`, { enabled: !entry.enabled }, { headers });
    await load();
  };
  const remove = async (entry: CatalogEntry) => {
    await axios.delete(`${apiUrl}/catalog/${entry.id}`, { headers });
    await load();
  };

  return (
    <div className="card card-full">
      <h2>Service catalog</h2>
      <p className="empty-state">
        Approve a service once and the agent pays it automatically within these limits. Once the catalog has an entry,
        every other x402 payment is held for approval.
      </p>
      {error && <div className="task-error">{error}</div>}
      {entries.length === 0 ? (
        <p className="empty-state">No services yet (the catalog is off until you add one).</p>
      ) : (
        <div className="tasks-list">
          {entries.map((entry) => (
            <div key={entry.id} className={`task-item ${entry.enabled ? 'success' : 'failure'}`}>
              <div className="task-info">
                <div className="task-type">{entry.origin}{entry.routes.join(', ')}</div>
                <div className="task-time">
                  up to {entry.maxPrice} per call, {entry.dailyCap} calls/day
                  {entry.dailyBudget ? `, budget ${entry.dailyBudget}/day` : ''} · {entry.category} · today: {entry.usedToday.calls} calls, {entry.usedToday.spent} spent
                </div>
              </div>
              <button onClick={() => void toggle(entry)}>{entry.enabled ? 'Disable' : 'Enable'}</button>
              <button onClick={() => void remove(entry)}>Remove</button>
            </div>
          ))}
        </div>
      )}
      <form onSubmit={(e) => void add(e)} style={{ display: 'grid', gap: 8, marginTop: 12 }}>
        <input placeholder="Origin, e.g. https://api.weather.example" required value={form.origin} onChange={(e) => setForm({ ...form, origin: e.target.value })} />
        <input placeholder="Routes (comma-separated), e.g. /v1/*" value={form.routes} onChange={(e) => setForm({ ...form, routes: e.target.value })} />
        <input placeholder="Max price per call, e.g. 0.002" required value={form.maxPrice} onChange={(e) => setForm({ ...form, maxPrice: e.target.value })} />
        <input type="number" min="1" placeholder="Calls per day" required value={form.dailyCap} onChange={(e) => setForm({ ...form, dailyCap: e.target.value })} />
        <input placeholder="Daily budget (optional)" value={form.dailyBudget} onChange={(e) => setForm({ ...form, dailyBudget: e.target.value })} />
        <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        <button type="submit">Add service</button>
      </form>
    </div>
  );
}
