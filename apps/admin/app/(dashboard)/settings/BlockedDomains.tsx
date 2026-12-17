'use client';

import { useEffect, useState } from 'react';
import { Ban, Loader2, Trash2 } from 'lucide-react';
import { notify } from '@/components/Toast';
import { ask } from '@/components/Ask';
import { addBlockedDomainAction, listBlockedDomainsAction, removeBlockedDomainAction } from './blocked-domains-actions';

type Row = { domain: string; reason: string | null; createdBy: string | null; createdAt: string };

/**
 * Email domains blocked by our team. Nobody can sign up, ask for a code or verify a company with an address on one
 * of these. Throwaway-mail services are already blocked by a built-in list; this is for anything that list misses.
 */
export function BlockedDomains() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [domain, setDomain] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const r = await listBlockedDomainsAction();
    if (r.success) setRows(r.domains); else { setRows([]); setError(r.error || 'Couldn’t load the list.'); }
  };
  useEffect(() => { void load(); }, []);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!domain.trim()) { setError('Enter a domain like example.com'); return; }
    setBusy(true); setError('');
    const r = await addBlockedDomainAction(domain, reason);
    setBusy(false);
    if (!r.success) { setError(r.error || 'Couldn’t block that domain.'); return; }
    notify(`${r.domain} is blocked.`);
    setDomain(''); setReason('');
    void load();
  };

  const remove = async (d: string) => {
    if (!(await ask({ title: `Unblock ${d}?`, message: 'People with an email on this domain will be able to sign up again.', confirmLabel: 'Unblock' }))) return;
    const r = await removeBlockedDomainAction(d);
    if (!r.success) { notify(r.error || 'Couldn’t unblock that domain.'); return; }
    notify(`${d} is unblocked.`);
    void load();
  };

  const field = 'h-10 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 text-sm text-gray-900 dark:text-white font-jakarta focus:outline-none focus:ring-2 focus:ring-gray-900/15';

  return (
    <section className="mt-8 border-t border-gray-200 dark:border-gray-800 pt-6">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white font-jakarta"><Ban className="w-4 h-4 text-gray-500" aria-hidden /> Blocked email domains</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 font-jakarta max-w-prose">
        Nobody can sign up, get a code or verify a company with an email on these domains. Throwaway-mail services are already blocked automatically; add a domain here when you see abuse from one that isn’t.
      </p>

      <form onSubmit={add} noValidate className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="bd-domain" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta mb-1">Domain</label>
          <input id="bd-domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="example.com" autoCapitalize="none" spellCheck={false} maxLength={190}
            aria-invalid={!!error || undefined} aria-describedby={error ? 'bd-error' : undefined} className={`${field} w-56`} />
        </div>
        <div className="flex-1 min-w-[12rem]">
          <label htmlFor="bd-reason" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta mb-1">Reason (for the team)</label>
          <input id="bd-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Fake sign-ups on 14 Dec" maxLength={200} className={`${field} w-full`} />
        </div>
        <button type="submit" disabled={busy} className="h-10 px-4 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold font-jakarta disabled:opacity-50 inline-flex items-center gap-2">
          {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Block domain
        </button>
      </form>
      {error && <p id="bd-error" role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400 font-jakarta">{error}</p>}

      <div className="mt-4">
        {rows === null ? (
          <p className="text-sm text-gray-500 font-jakarta">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-600 dark:text-gray-400 font-jakarta">No domains blocked by the team yet.</p>
        ) : (
          <ul className="divide-y divide-gray-200 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-800">
            {rows.map((r) => (
              <li key={r.domain} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white font-mono truncate">{r.domain}</p>
                  <p className="text-xs text-gray-600 dark:text-gray-400 font-jakarta truncate">
                    {r.reason || 'No reason given'} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{r.createdBy ? ` · ${r.createdBy}` : ''}
                  </p>
                </div>
                <button type="button" onClick={() => remove(r.domain)} className="shrink-0 inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-gray-300 dark:border-gray-700 text-xs font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 font-jakarta">
                  <Trash2 className="w-3.5 h-3.5" aria-hidden /> Unblock
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
