'use client';

import { useEffect, useMemo, useState } from 'react';
import { Star } from 'lucide-react';
import {
  FEEDBACK_KINDS, FEEDBACK_KIND_LABEL, FEEDBACK_NOTE_MAX, FEEDBACK_OPEN_STATUSES, FEEDBACK_PORTALS, FEEDBACK_PORTAL_LABEL,
  FEEDBACK_REPLY_MAX, FEEDBACK_STATUSES, FEEDBACK_STATUS_LABEL, type FeedbackStatus,
} from '@udyaibase/utils/portal-feedback';
import { notify } from '@/components/Toast';
import { listFeedbackAction, updateFeedbackAction, type FeedbackRow } from './actions';

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

type View = 'open' | FeedbackStatus | 'all';
const VIEWS: { id: View; label: string }[] = [
  { id: 'open', label: 'Needs a decision' },
  { id: 'PLANNED', label: 'Planned' },
  { id: 'DONE', label: 'Done' },
  { id: 'NOT_PLANNED', label: 'Not planned' },
  { id: 'all', label: 'All' },
];
const STATUS_STYLE: Record<FeedbackStatus, string> = {
  NEW: 'bg-brand/10 text-brand',
  REVIEWING: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300',
  PLANNED: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300',
  DONE: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300',
  NOT_PLANNED: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400',
};

/** Feedback and feature requests from the three portals: read, sort, decide, reply. */
export default function FeedbackPage() {
  const [rows, setRows] = useState<FeedbackRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>('open');
  const [portal, setPortal] = useState('');
  const [kind, setKind] = useState('');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ status: FeedbackStatus; staffNote: string; reply: string }>({ status: 'NEW', staffNote: '', reply: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await listFeedbackAction();
    if (res.success) { setRows(res.rows); setTotal(res.total); setLoadError(''); } else setLoadError(res.error);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const inView = (r: FeedbackRow, v: View) => (v === 'all' ? true : v === 'open' ? FEEDBACK_OPEN_STATUSES.includes(r.status) : r.status === v);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.id, rows.filter((r) => inView(r, v.id)).length])) as Record<View, number>, [rows]);
  const rated = useMemo(() => rows.filter((r) => r.rating), [rows]);
  const average = rated.length ? rated.reduce((sum, r) => sum + (r.rating || 0), 0) / rated.length : null;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => inView(r, view)
      && (!portal || r.portal === portal)
      && (!kind || r.kind === kind)
      && (!q || r.message.toLowerCase().includes(q) || r.accountName.toLowerCase().includes(q) || r.accountEmail.toLowerCase().includes(q) || r.reference.toLowerCase().includes(q)));
  }, [rows, view, portal, kind, query]);

  const startEdit = (row: FeedbackRow) => {
    setEditing(row.id); setFormError('');
    setDraft({ status: row.status, staffNote: row.staffNote ?? '', reply: row.reply ?? '' });
  };

  const save = async (row: FeedbackRow) => {
    if (busy) return;
    setBusy(true); setFormError('');
    const res = await updateFeedbackAction(row.id, draft);
    setBusy(false);
    if (!res.success) { setFormError(res.error); return; }
    notify(`${row.reference} saved.`, 'success');
    setEditing(null);
    await load();
  };

  /** One click for the commonest move: a new item the team has started looking at. */
  const markReviewing = async (row: FeedbackRow) => {
    if (busy) return;
    setBusy(true);
    const res = await updateFeedbackAction(row.id, { status: 'REVIEWING', staffNote: row.staffNote, reply: row.reply });
    setBusy(false);
    if (!res.success) { notify(res.error, 'error'); return; }
    notify(`${row.reference} is under review.`, 'success');
    await load();
  };

  const filtering = !!portal || !!kind || !!query.trim();

  return (
    <div className="space-y-5 max-w-4xl">
      <div>
        <h1 className="font-sora font-bold text-2xl text-navy dark:text-white">Feedback</h1>
        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
          Ideas, feature requests and feedback sent from inside the founder, hiring and events portals. Give each one a status;
          the sender sees the status and your reply in their portal. Nothing is emailed from here.
        </p>
      </div>

      {!loading && !loadError && rows.length > 0 && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">Needs a decision</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{counts.open}</dd></div>
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">Planned</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{counts.PLANNED}</dd></div>
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">Done</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{counts.DONE}</dd></div>
          <div className="card p-4">
            <dt className="text-xs text-gray-500 dark:text-gray-400">Average rating</dt>
            <dd className="font-sora font-bold text-2xl text-navy dark:text-white">{average === null ? 'None yet' : `${average.toFixed(1)} of 5`}</dd>
            {average !== null && <dd className="text-xs text-gray-500 dark:text-gray-400">from {rated.length} rating{rated.length === 1 ? '' : 's'}</dd>}
          </div>
        </dl>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => setView(v.id)}
            className={`px-3.5 py-2 rounded-lg text-sm font-semibold border ${view === v.id ? 'bg-brand text-white border-brand' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
            {v.label} <span className="tabular-nums opacity-80">{counts[v.id] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="fb-search" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Search</label>
          <input id="fb-search" type="search" className="input-field text-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Words, a name, an email or FB-1234ABCD" />
        </div>
        <div>
          <label htmlFor="fb-portal" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Portal</label>
          <select id="fb-portal" className="input-field text-sm" value={portal} onChange={(e) => setPortal(e.target.value)}>
            <option value="">All portals</option>
            {FEEDBACK_PORTALS.map((p) => <option key={p} value={p}>{FEEDBACK_PORTAL_LABEL[p]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="fb-kind" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Kind</label>
          <select id="fb-kind" className="input-field text-sm" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">All kinds</option>
            {FEEDBACK_KINDS.map((k) => <option key={k} value={k}>{FEEDBACK_KIND_LABEL[k]}</option>)}
          </select>
        </div>
        {filtering && <button type="button" onClick={() => { setPortal(''); setKind(''); setQuery(''); }} className="btn-outline text-sm">Clear</button>}
      </div>

      {total > rows.length && (
        <p role="status" className="text-sm text-gray-600 dark:text-gray-400">Showing the newest {rows.length} of {total.toLocaleString('en-IN')}.</p>
      )}

      {loading ? (
        <p role="status" className="card p-5 text-sm text-gray-600 dark:text-gray-400">Loading feedback…</p>
      ) : loadError ? (
        <p role="alert" className="card p-5 text-sm text-red-600 dark:text-red-400">{loadError}</p>
      ) : shown.length === 0 ? (
        <p className="card p-5 text-sm text-gray-600 dark:text-gray-400">
          {rows.length === 0 ? 'No feedback has been sent yet. It appears here as soon as someone sends it from a portal.'
            : filtering ? 'Nothing matches these filters.'
            : view === 'open' ? 'Nothing is waiting for a decision.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((row) => (
            <li key={row.id} className="card p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-navy dark:text-white">
                    {FEEDBACK_KIND_LABEL[row.kind]} <span className="ml-1 text-xs font-normal text-gray-500 dark:text-gray-400">{row.reference}</span>
                  </p>
                  <p className="text-sm text-gray-700 dark:text-gray-300 mt-0.5 break-words">{row.accountName} · {row.accountEmail} · {FEEDBACK_PORTAL_LABEL[row.portal]}</p>
                </div>
                <span className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${STATUS_STYLE[row.status]}`}>{FEEDBACK_STATUS_LABEL[row.status]}</span>
              </div>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                <span>Sent {dateText(row.createdAt)}</span>
                {row.fromPath && <><span aria-hidden>·</span><span className="break-all">From {row.fromPath}</span></>}
                {row.rating && (
                  <><span aria-hidden>·</span>
                    <span className="inline-flex items-center gap-1" aria-label={`Rated the portal ${row.rating} out of 5`}>
                      <Star className="h-3.5 w-3.5 fill-yellow-400 text-yellow-400" aria-hidden /> {row.rating} of 5
                    </span></>
                )}
                {!row.canContact && <><span aria-hidden>·</span><span className="font-semibold text-gray-700 dark:text-gray-300">Asked not to be emailed</span></>}
              </p>
              <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line break-words">{row.message}</p>

              {editing !== row.id && row.reply && (
                <p className="rounded-xl bg-gray-50 dark:bg-gray-800/50 p-3 text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line break-words">
                  <span className="font-semibold">Reply the sender sees: </span>{row.reply}
                  <span className="block mt-1 text-xs text-gray-500 dark:text-gray-400">{[row.repliedByEmail, dateText(row.repliedAt)].filter(Boolean).join(' · ')}</span>
                </p>
              )}
              {editing !== row.id && row.staffNote && (
                <p className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 p-3 text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">
                  <span className="font-semibold">Team note (private): </span>{row.staffNote}
                </p>
              )}

              {editing === row.id ? (
                <div className="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                  <div className="max-w-xs">
                    <label htmlFor={`st-${row.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Status</label>
                    <select id={`st-${row.id}`} className="input-field text-sm" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as FeedbackStatus })}>
                      {FEEDBACK_STATUSES.map((s) => <option key={s} value={s}>{FEEDBACK_STATUS_LABEL[s]}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor={`rp-${row.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Reply <span className="font-normal text-gray-500">(the sender sees this in their portal; optional)</span></label>
                    <textarea id={`rp-${row.id}`} rows={3} maxLength={FEEDBACK_REPLY_MAX} className="input-field text-sm" value={draft.reply} onChange={(e) => setDraft({ ...draft, reply: e.target.value })} placeholder="Thanks for this. We've added it to what we're building next." />
                  </div>
                  <div>
                    <label htmlFor={`nt-${row.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Team note <span className="font-normal text-gray-500">(private; optional)</span></label>
                    <textarea id={`nt-${row.id}`} rows={2} maxLength={FEEDBACK_NOTE_MAX} className="input-field text-sm" value={draft.staffNote} onChange={(e) => setDraft({ ...draft, staffNote: e.target.value })} />
                  </div>
                  {formError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => save(row)} className="btn-brand text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
                    <button type="button" onClick={() => { setEditing(null); setFormError(''); }} className="btn-outline text-sm">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => startEdit(row)} className="btn-brand text-sm">{row.reply ? 'Change status or reply' : 'Set status and reply'}</button>
                  {row.status === 'NEW' && <button type="button" disabled={busy} onClick={() => markReviewing(row)} className="btn-outline text-sm disabled:opacity-50">Mark under review</button>}
                  {row.canContact && <a href={`mailto:${row.accountEmail}?subject=${encodeURIComponent(`Your feedback ${row.reference}`)}`} className="btn-outline text-sm">Email the sender</a>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
