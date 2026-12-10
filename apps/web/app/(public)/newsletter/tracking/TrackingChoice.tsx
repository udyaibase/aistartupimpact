'use client';

import { useState } from 'react';

/** One switch: count my opens and clicks, or don't. Saved straight away, changeable again from the same page. */
export default function TrackingChoice({ email, signature, initiallyOff }: { email: string; signature: string; initiallyOff: boolean }) {
  const [off, setOff] = useState(initiallyOff);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const save = async (next: boolean) => {
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await fetch('/api/newsletter/tracking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, signature, tracking: next ? 'off' : 'on' }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { setError(data.error || 'We couldn’t save your choice. Please try again.'); return; }
      setOff(next);
      setMessage(next ? 'Done. We no longer count your opens and clicks.' : 'Done. Counting is back on for your address.');
    } catch {
      setError('We couldn’t reach the server. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-4">
      <p className="text-sm text-gray-800 dark:text-gray-200">
        For <strong className="break-all">{email}</strong>, counting is currently <strong>{off ? 'off' : 'on'}</strong>.
      </p>
      <button type="button" disabled={busy} onClick={() => save(!off)} className="px-4 py-2.5 rounded-lg bg-brand text-white text-sm font-semibold hover:bg-brand-600 disabled:opacity-50">
        {busy ? 'Saving…' : off ? 'Turn counting back on' : 'Stop counting my opens and clicks'}
      </button>
      {message && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p>}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
