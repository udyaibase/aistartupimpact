'use client';

import { useCallback, useEffect, useState } from 'react';
import { AUDIT_SOURCES, AUDIT_SOURCE_HELP, AUDIT_SOURCE_LABEL, STAFF_AUDIT_RETENTION_DAYS, integritySentence, type AuditSource, type IntegrityResult } from '@udyaibase/utils/audit-trail';
import { notify } from '@/components/Toast';
import {
  addLegalHoldAction, checkIntegrityAction, exportAuditTrailAction, listLegalHoldsAction, loadAuditTrailAction, releaseLegalHoldAction,
  type LegalHoldRow,
} from './actions';
import type { AuditTrailRow } from '@/lib/audit-trail';

const whenText = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const dayText = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function saveFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Filter = { source: AuditSource | 'ALL'; q: string; from: string; to: string };
const EMPTY: Filter = { source: 'ALL', q: '', from: '', to: '' };
const toServer = (f: Filter) => ({ sources: f.source === 'ALL' ? [] : [f.source], q: f.q, from: f.from || null, to: f.to || null });

/** Audit log: every record of who did what, in one place, with an export for a court or regulator. */
export default function AuditLogPage() {
  const [draft, setDraft] = useState<Filter>(EMPTY);
  const [filter, setFilter] = useState<Filter>(EMPTY);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AuditTrailRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const [integrity, setIntegrity] = useState<IntegrityResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<{ fileName: string; sha256: string; rows: number; capped: boolean } | null>(null);

  const [holds, setHolds] = useState<LegalHoldRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [hold, setHold] = useState({ caseRef: '', reason: '' });
  const [holdError, setHoldError] = useState<{ field?: string; text: string } | null>(null);
  const [releasing, setReleasing] = useState<string | null>(null);
  const [releaseNote, setReleaseNote] = useState('');
  const [releaseError, setReleaseError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (f: Filter, p: number) => {
    setLoading(true);
    const res = await loadAuditTrailAction(toServer(f), p);
    if (res.success) { setRows(res.rows); setTotal(res.total); setPageSize(res.pageSize); setLoadError(''); } else setLoadError(res.error);
    setLoading(false);
  }, []);
  const loadHolds = useCallback(async () => {
    const res = await listLegalHoldsAction();
    if (res.success) setHolds(res.holds);
  }, []);

  useEffect(() => { void load(filter, page); }, [load, filter, page]);
  useEffect(() => { void loadHolds(); }, [loadHolds]);

  const search = (e: React.FormEvent) => { e.preventDefault(); setOpen(null); setPage(1); setFilter({ ...draft, q: draft.q.trim() }); };
  const clear = () => { setDraft(EMPTY); setOpen(null); setPage(1); setFilter(EMPTY); };

  const runCheck = async () => {
    setChecking(true);
    const res = await checkIntegrityAction();
    setChecking(false);
    if (res.success) setIntegrity(res.result); else notify(res.error, 'error');
  };

  const runExport = async () => {
    setExporting(true);
    const res = await exportAuditTrailAction(toServer(filter));
    setExporting(false);
    if (!res.success) { notify(res.error, 'error'); return; }
    saveFile(res.file.fileName, res.file.csv, 'text/csv;charset=utf-8');
    saveFile(res.file.recordName, res.file.record, 'text/plain;charset=utf-8');
    setLastExport({ fileName: res.file.fileName, sha256: res.file.sha256, rows: res.file.rows, capped: res.file.capped });
    notify(`Exported ${res.file.rows.toLocaleString('en-IN')} entries.`, 'success');
  };

  const addHold = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setHoldError(null);
    const res = await addLegalHoldAction(hold);
    setBusy(false);
    if (!res.success) { setHoldError({ field: 'field' in res ? res.field : undefined, text: res.error }); return; }
    notify('Legal hold started. No logs will be deleted until it is released.', 'success');
    setAdding(false); setHold({ caseRef: '', reason: '' });
    await loadHolds();
  };

  const release = async (id: string) => {
    if (busy) return;
    setBusy(true); setReleaseError('');
    const res = await releaseLegalHoldAction(id, releaseNote);
    setBusy(false);
    if (!res.success) { setReleaseError(res.error); return; }
    notify('Hold released.', 'success');
    setReleasing(null); setReleaseNote('');
    await loadHolds();
  };

  const activeHolds = holds.filter((h) => !h.releasedAt);
  const pastHolds = holds.filter((h) => h.releasedAt);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const filtered = filter.source !== 'ALL' || !!filter.q || !!filter.from || !!filter.to;

  return (
    <div className="space-y-5 max-w-6xl min-w-0">
      <div>
        <h1 className="font-sora font-bold text-2xl text-navy dark:text-white">Audit log</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
          Every record of who did what, across the website, the three portals and this admin. Search for a person or a date range, then export
          the result to hand to a court, a regulator or your lawyer. Searching by email also finds the records of an account that has since
          been deleted. Your searches and exports here are recorded too.
        </p>
      </div>

      <form onSubmit={search} className="card p-4 flex flex-wrap items-end gap-3">
        <div className="grow basis-64 min-w-0">
          <label htmlFor="al-q" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Person, email, IP address or word</label>
          <input id="al-q" type="search" className="input-field text-sm" maxLength={120} placeholder="name@example.com" value={draft.q} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
        </div>
        <div className="grow basis-44 min-w-0">
          <label htmlFor="al-source" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Which log</label>
          <select id="al-source" className="input-field text-sm" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value as Filter['source'] })}>
            <option value="ALL">All logs</option>
            {AUDIT_SOURCES.map((s) => <option key={s} value={s}>{AUDIT_SOURCE_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="al-from" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">From</label>
          <input id="al-from" type="date" className="input-field text-sm" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </div>
        <div>
          <label htmlFor="al-to" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">To</label>
          <input id="al-to" type="date" className="input-field text-sm" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-brand text-sm">Search</button>
          {filtered && <button type="button" onClick={clear} className="btn-outline text-sm">Clear</button>}
        </div>
        {draft.source !== 'ALL' && <p className="basis-full text-xs text-gray-600 dark:text-gray-400">{AUDIT_SOURCE_HELP[draft.source]}</p>}
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm text-gray-700 dark:text-gray-300">
          {loading ? 'Loading…' : `${total.toLocaleString('en-IN')} ${total === 1 ? 'entry' : 'entries'}${filtered ? ' match' : ''}`}
        </p>
        <button type="button" onClick={runExport} disabled={exporting || loading || total === 0} className="btn-outline text-sm disabled:opacity-50">
          {exporting ? 'Preparing…' : 'Export these entries'}
        </button>
      </div>

      {lastExport && (
        <div role="status" className="card p-4 text-sm text-gray-800 dark:text-gray-200 space-y-1">
          <p className="font-semibold text-navy dark:text-white">Two files were downloaded</p>
          <p><span className="font-medium">{lastExport.fileName}</span> holds the {lastExport.rows.toLocaleString('en-IN')} entries. The second file is the export record: who made it, when, what it covers and the fingerprint below. Keep both together.</p>
          <p className="break-all text-xs text-gray-600 dark:text-gray-400">SHA-256: {lastExport.sha256}</p>
          {lastExport.capped && <p className="text-amber-700 dark:text-amber-400">Only the first {lastExport.rows.toLocaleString('en-IN')} entries were exported. Narrow the dates and export again for the rest.</p>}
        </div>
      )}

      {loadError ? (
        <p role="alert" className="card p-5 text-sm text-red-600 dark:text-red-400">{loadError}</p>
      ) : !loading && rows.length === 0 ? (
        <p className="card p-5 text-sm text-gray-600 dark:text-gray-400">{filtered ? 'Nothing matches. Try a wider date range or a different word.' : 'No entries yet.'}</p>
      ) : (
        <div className="card relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-600 dark:text-gray-400 border-b border-gray-200 dark:border-gray-800">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold whitespace-nowrap">When</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Log</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Who</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">Action</th>
                <th scope="col" className="px-4 py-2.5 font-semibold">On</th>
                <th scope="col" className="px-4 py-2.5 font-semibold"><span className="sr-only">Details</span></th>
              </tr>
            </thead>
            <tbody className={loading ? 'opacity-50' : ''}>
              {rows.map((r) => (
                <FragmentRow key={r.id} row={r} open={open === r.id} onToggle={() => setOpen(open === r.id ? null : r.id)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between gap-3">
          <button type="button" className="btn-outline text-sm disabled:opacity-50" disabled={page <= 1 || loading} onClick={() => { setOpen(null); setPage(page - 1); }}>Newer</button>
          <p className="text-sm text-gray-600 dark:text-gray-400">Page {page} of {pages.toLocaleString('en-IN')}</p>
          <button type="button" className="btn-outline text-sm disabled:opacity-50" disabled={page >= pages || loading} onClick={() => { setOpen(null); setPage(page + 1); }}>Older</button>
        </nav>
      )}

      <section aria-labelledby="al-integrity" className="card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 id="al-integrity" className="font-sora font-bold text-lg text-navy dark:text-white">Has the staff log been altered?</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              Each staff entry is numbered and sealed with a fingerprint of the entry before it, and cannot be edited. This check re-computes
              every fingerprint. The same check runs by itself every day, saves the latest entry as a checkpoint, and emails you if it
              fails. Staff entries are kept for {Math.round(STAFF_AUDIT_RETENTION_DAYS / 365)} years.
            </p>
          </div>
          <button type="button" onClick={runCheck} disabled={checking} className="btn-outline text-sm disabled:opacity-50">{checking ? 'Checking…' : 'Check now'}</button>
        </div>
        {integrity && (
          <p role="status" className={`rounded-xl p-3 text-sm ${integrity.ok ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-900 dark:text-emerald-200' : 'bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200'}`}>
            {integritySentence(integrity)}
            {!integrity.ok && integrity.broken.length > 0 && ` Entry numbers: ${integrity.broken.slice(0, 20).join(', ')}${integrity.broken.length > 20 ? '…' : ''}.`}
            {!integrity.ok && integrity.broken.length > 0 && integrity.checkpointProblem ? ` ${integrity.checkpointProblem}` : ''}
            {!integrity.ok && ' Start a legal hold below, then tell your developer and your lawyer before relying on the log.'}
          </p>
        )}
      </section>

      <section aria-labelledby="al-holds" className="card p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 id="al-holds" className="font-sora font-bold text-lg text-navy dark:text-white">Legal holds</h2>
            <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
              Logs are normally deleted when their time is up. Start a hold when a court case, complaint or investigation needs records kept:
              while any hold is active, no log is deleted. Release it when your lawyer says the matter is closed.
            </p>
          </div>
          {!adding && <button type="button" onClick={() => { setAdding(true); setHoldError(null); }} className="btn-brand text-sm">Start a hold</button>}
        </div>

        {activeHolds.length > 0 && (
          <p role="status" className="rounded-xl bg-amber-50 dark:bg-amber-900/20 p-3 text-sm font-semibold text-amber-900 dark:text-amber-200">
            {activeHolds.length === 1 ? 'A hold is active' : `${activeHolds.length} holds are active`}: log deletion is paused.
          </p>
        )}

        {adding && (
          <form onSubmit={addHold} className="space-y-3 rounded-xl bg-gray-50 dark:bg-gray-800/50 p-4">
            <div>
              <label htmlFor="lh-case" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Case name or number</label>
              <input id="lh-case" className="input-field text-sm" maxLength={120} value={hold.caseRef} onChange={(e) => setHold({ ...hold, caseRef: e.target.value })}
                aria-invalid={holdError?.field === 'caseRef'} aria-describedby={holdError?.field === 'caseRef' ? 'lh-error' : undefined} />
            </div>
            <div>
              <label htmlFor="lh-reason" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Why the records must be kept</label>
              <textarea id="lh-reason" rows={2} className="input-field text-sm" maxLength={1000} value={hold.reason} onChange={(e) => setHold({ ...hold, reason: e.target.value })}
                aria-invalid={holdError?.field === 'reason'} aria-describedby={holdError?.field === 'reason' ? 'lh-error' : undefined} />
            </div>
            {holdError && <p id="lh-error" role="alert" className="text-sm text-red-600 dark:text-red-400">{holdError.text}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="btn-brand text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Start hold'}</button>
              <button type="button" onClick={() => { setAdding(false); setHoldError(null); }} className="btn-outline text-sm">Cancel</button>
            </div>
          </form>
        )}

        {holds.length === 0 && !adding ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">No hold has been started.</p>
        ) : (
          <ul className="space-y-2">
            {[...activeHolds, ...pastHolds].map((h) => (
              <li key={h.id} className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-navy dark:text-white break-words">{h.caseRef} <span className={`ml-1 text-xs font-semibold ${h.releasedAt ? 'text-gray-500 dark:text-gray-400' : 'text-amber-700 dark:text-amber-400'}`}>{h.releasedAt ? 'Released' : 'Active'}</span></p>
                    <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">{h.reason}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      Started {dayText(h.createdAt)} by {h.createdByEmail}
                      {h.releasedAt ? ` · Released ${dayText(h.releasedAt)} by ${h.releasedByEmail}: ${h.releaseNote}` : ''}
                    </p>
                  </div>
                  {!h.releasedAt && releasing !== h.id && <button type="button" onClick={() => { setReleasing(h.id); setReleaseNote(''); setReleaseError(''); }} className="btn-outline text-sm shrink-0">Release…</button>}
                </div>
                {releasing === h.id && (
                  <div className="space-y-2">
                    <label htmlFor={`rel-${h.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300">Why the hold can end <span className="font-normal text-gray-500">(kept as the record)</span></label>
                    <textarea id={`rel-${h.id}`} rows={2} maxLength={1000} className="input-field text-sm" value={releaseNote} onChange={(e) => setReleaseNote(e.target.value)} aria-invalid={!!releaseError} aria-describedby={releaseError ? `rel-err-${h.id}` : undefined} />
                    {releaseError && <p id={`rel-err-${h.id}`} role="alert" className="text-sm text-red-600 dark:text-red-400">{releaseError}</p>}
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => release(h.id)} className="btn-brand text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Release hold'}</button>
                      <button type="button" onClick={() => { setReleasing(null); setReleaseError(''); }} className="btn-outline text-sm">Cancel</button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function FragmentRow({ row, open, onToggle }: { row: AuditTrailRow; open: boolean; onToggle: () => void }) {
  const hasMore = !!(row.detail || row.ip || row.ref);
  return (
    <>
      <tr className="border-b border-gray-100 dark:border-gray-800/60 align-top">
        <td className="px-4 py-2.5 whitespace-nowrap text-gray-700 dark:text-gray-300">{whenText(row.at)}</td>
        <td className="px-4 py-2.5 whitespace-nowrap text-gray-600 dark:text-gray-400">{AUDIT_SOURCE_LABEL[row.source]}</td>
        <td className="px-4 py-2.5 text-gray-900 dark:text-gray-100 min-w-[12rem] [overflow-wrap:anywhere]">{row.actor || '—'}</td>
        <td className="px-4 py-2.5 font-medium text-navy dark:text-white">{row.action}</td>
        <td className="px-4 py-2.5 text-gray-700 dark:text-gray-300 min-w-[10rem] [overflow-wrap:anywhere]">{row.target}</td>
        <td className="px-4 py-2.5 text-right">
          {hasMore && <button type="button" aria-expanded={open} onClick={onToggle} className="text-sm font-semibold text-brand hover:underline whitespace-nowrap">{open ? 'Hide' : 'Details'}</button>}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-gray-100 dark:border-gray-800/60 bg-gray-50 dark:bg-gray-800/40">
          <td colSpan={6} className="px-4 py-3 text-sm text-gray-800 dark:text-gray-200 space-y-1">
            {row.detail && <p className="whitespace-pre-wrap break-all">{row.detail}</p>}
            <p className="text-xs text-gray-600 dark:text-gray-400">
              {[row.ip && `IP address ${row.ip}`, row.ref && `Reference ${row.ref}`].filter(Boolean).join(' · ')}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}
