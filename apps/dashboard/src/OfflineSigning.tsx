import { useState } from 'react';
import axios from 'axios';

interface Exported {
  id: string;
  txHash: string;
  fingerprint: string;
  xdr: string;
  frames: string[];
  expiresAt: number;
}

/** Cold-signing round trip: export a prepared transaction, then import the signed one. */
export function OfflineSigning({ apiUrl, apiToken }: { apiUrl: string; apiToken: string }) {
  const headers = apiToken ? { Authorization: `Bearer ${apiToken}` } : {};
  const [xdr, setXdr] = useState('');
  const [exported, setExported] = useState<Exported | null>(null);
  const [signedXdr, setSignedXdr] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const fail = (err: unknown, fallback: string) =>
    setMessage({ ok: false, text: axios.isAxiosError(err) ? err.response?.data?.error ?? fallback : fallback });

  const doExport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await axios.post(`${apiUrl}/offline/exports`, { xdr: xdr.trim() }, { headers });
      setExported(res.data.export);
      setMessage({ ok: true, text: 'Prepared. Take the file or the frames to the offline signer.' });
    } catch (err) {
      fail(err, 'Could not prepare the transaction');
    }
  };

  const doImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exported) return;
    try {
      const res = await axios.post(`${apiUrl}/offline/import`, { id: exported.id, signedXdr: signedXdr.trim() }, { headers });
      setMessage({ ok: true, text: `Submitted. Transaction ${res.data.txHash}` });
      setExported(null);
      setSignedXdr('');
    } catch (err) {
      fail(err, 'Could not import the signed transaction');
    }
  };

  const download = () => {
    if (!exported) return;
    const blob = new Blob([JSON.stringify({ id: exported.id, xdr: exported.xdr, fingerprint: exported.fingerprint }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `nodal-offline-${exported.fingerprint}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="card card-full">
      <h2>Offline signing</h2>
      {message && <div className={message.ok ? 'task-time' : 'task-error'}>{message.text}</div>}

      <h3>1. Prepare</h3>
      <form onSubmit={(e) => void doExport(e)} style={{ display: 'grid', gap: 8 }}>
        <textarea placeholder="Unsigned transaction envelope (base64 XDR)" required rows={3} value={xdr} onChange={(e) => setXdr(e.target.value)} />
        <button type="submit">Prepare for offline signing</button>
      </form>

      {exported && (
        <>
          <p>
            Fingerprint <strong>{exported.fingerprint}</strong> (check it matches on the offline machine). Expires{' '}
            {new Date(exported.expiresAt).toLocaleString()}.
          </p>
          <button onClick={download}>Download file</button>
          <details>
            <summary>{exported.frames.length} frame(s) for an animated QR code</summary>
            <p className="empty-state">Show each frame as a QR code in order; the offline signer scans them all.</p>
            <textarea readOnly rows={Math.min(exported.frames.length, 6) + 1} value={exported.frames.join('\n')} />
          </details>

          <h3>2. Import the signed transaction</h3>
          <form onSubmit={(e) => void doImport(e)} style={{ display: 'grid', gap: 8 }}>
            <textarea placeholder="Signed transaction envelope (base64 XDR)" required rows={3} value={signedXdr} onChange={(e) => setSignedXdr(e.target.value)} />
            <button type="submit">Verify and submit</button>
          </form>
          <p className="empty-state">
            It is submitted only if it is the same transaction and every signature verifies.
          </p>
        </>
      )}
    </div>
  );
}
