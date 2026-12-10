'use client';

import { useEffect, useMemo, useState } from 'react';
import { PRIVACY_KIND_LABEL, PRIVACY_PORTAL_LABEL, PRIVACY_STATUS_LABEL, REPLY_DAYS, LEGAL_LIMIT_DAYS } from '@udyaibase/utils/privacy-requests';
import { notify } from '@/components/Toast';
import { listPrivacyRequestsAction, updatePrivacyRequestAction, type PrivacyRequestRow } from './actions';

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Privacy requests: each person's request about their data, with the date we must reply by. */
export default function PrivacyRequestsPage() {
  const [rows, setRows] = useState<PrivacyRequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showDone, setShowDone] = useState(false);
  const [closing, setClosing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await listPrivacyRequestsAction();
    if (res.success) { setRows(res.rows); setLoadError(''); } else setLoadError(res.error);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const open = useMemo(() => rows.filter((r) => r.status !== 'RESOLVED'), [rows]);
  const done = useMemo(() => rows.filter((r) => r.status === 'RESOLVED'), [rows]);
  const late = open.filter((r) => r.daysLeft < 0).length;
  const shown = showDone ? done : open;

  const move = async (row: PrivacyRequestRow, status: 'IN_PROGRESS' | 'RESOLVED') => {
    if (busy) return;
    setBusy(true); setFormError('');
    const res = await updatePrivacyRequestAction(row.id, status, status === 'RESOLVED' ? note : null);
    setBusy(false);
    if (!res.success) { if (status === 'RESOLVED') setFormError(res.error); else notify(res.error, 'error'); return; }
    notify(status === 'RESOLVED' ? `${row.reference} closed.` : `${row.reference} marked in progress.`, 'success');
    setClosing(null); setNote('');
    await load();
  };

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-sora font-bold text-2xl text-navy dark:text-white">Privacy requests</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
          Requests people sent about their own data. We promise a reply within {REPLY_DAYS} days; the law allows at most {LEGAL_LIMIT_DAYS}.
          Confirm it is really the person, by writing to the email on the request, before you send, change or delete anything.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-pressed={!showDone} onClick={() => setShowDone(false)} className={`px-3.5 py-2 rounded-lg text-sm font-semibold border ${!showDone ? 'bg-brand text-white border-brand' : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'}`}>To answer ({open.length})</button>
        <button type="button" aria-pressed={showDone} onClick={() => setShowDone(true)} className={`px-3.5 py-2 rounded-lg text-sm font-semibold border ${showDone ? 'bg-brand text-white border-brand' : 'bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'}`}>Resolved ({done.length})</button>
        {late > 0 && <span role="status" className="text-sm font-semibold text-red-600 dark:text-red-400">{late} past the reply date</span>}
      </div>

      {loading ? (
        <p role="status" className="card p-5 text-sm text-gray-600 dark:text-gray-400">Loading requests…</p>
      ) : loadError ? (
        <p role="alert" className="card p-5 text-sm text-red-600 dark:text-red-400">{loadError}</p>
      ) : shown.length === 0 ? (
        <p className="card p-5 text-sm text-gray-600 dark:text-gray-400">{showDone ? 'No request has been resolved yet.' : 'No request is waiting for an answer.'}</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((row) => (
            <li key={row.id} className="card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-navy dark:text-white">{PRIVACY_KIND_LABEL[row.kind]} <span className="ml-1 text-xs font-normal text-gray-500 dark:text-gray-400">{row.reference}</span></p>
                  <p className="text-sm text-gray-700 dark:text-gray-300 mt-0.5 break-words">{row.name} · {row.email}{row.portal ? ` · ${PRIVACY_PORTAL_LABEL[row.portal]}` : ''}</p>
                </div>
                <p className={`text-sm font-semibold shrink-0 ${row.status === 'RESOLVED' ? 'text-gray-600 dark:text-gray-400' : row.daysLeft < 0 ? 'text-red-600 dark:text-red-400' : row.daysLeft <= 7 ? 'text-amber-700 dark:text-amber-300' : 'text-gray-700 dark:text-gray-300'}`}>
                  {row.status === 'RESOLVED' ? `Resolved ${dateText(row.resolvedAt)}`
                    : row.daysLeft < 0 ? `${-row.daysLeft} day${row.daysLeft === -1 ? '' : 's'} late`
                    : `Reply by ${dateText(row.dueAt)} (${row.daysLeft} day${row.daysLeft === 1 ? '' : 's'} left)`}
                </p>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">Received {dateText(row.createdAt)} · {PRIVACY_STATUS_LABEL[row.status]}</p>
              {row.details && <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line">{row.details}</p>}
              {row.kind === 'NOMINATION' && (
                <p className="rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3 text-sm text-gray-800 dark:text-gray-200">
                  <span className="font-semibold">Nominee: </span>{row.nomineeName} · {row.nomineeEmail}{row.nomineeRelation ? ` · ${row.nomineeRelation}` : ''}
                </p>
              )}
              {row.resolutionNote && (
                <p className="rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line">
                  <span className="font-semibold">What was done: </span>{row.resolutionNote}{row.resolvedByEmail ? ` (${row.resolvedByEmail})` : ''}
                </p>
              )}
              {row.status !== 'RESOLVED' && (closing === row.id ? (
                <div className="space-y-2">
                  <label htmlFor={`note-${row.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300">What was done <span className="font-normal text-gray-500">(kept as the record)</span></label>
                  <textarea id={`note-${row.id}`} rows={3} maxLength={2000} className="input-field text-sm" value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={!!formError} aria-describedby={formError ? `err-${row.id}` : undefined} placeholder="For example: identity confirmed by email on 12 Dec; account and applications deleted; person told." />
                  {formError && <p id={`err-${row.id}`} role="alert" className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => move(row, 'RESOLVED')} className="btn-brand text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Close request'}</button>
                    <button type="button" onClick={() => { setClosing(null); setNote(''); setFormError(''); }} className="btn-outline text-sm">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {row.status === 'OPEN' && <button type="button" disabled={busy} onClick={() => move(row, 'IN_PROGRESS')} className="btn-outline text-sm disabled:opacity-50">Mark in progress</button>}
                  <button type="button" onClick={() => { setClosing(row.id); setNote(''); setFormError(''); }} className="btn-brand text-sm">Resolve…</button>
                  <a href={`mailto:${row.email}?subject=${encodeURIComponent(`Your privacy request ${row.reference}`)}`} className="btn-outline text-sm">Email the person</a>
                </div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
