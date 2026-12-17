'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  BUDGET_RANGES, LEAD_KINDS, LEAD_KIND_LABEL, LEAD_LIMITS, LEAD_OPEN_STATUSES, LEAD_STATUSES, LEAD_STATUS_LABEL,
  PARTNER_TYPES, STORY_CHANNELS, STORY_STAGES, TIMELINES, type LeadKind, type LeadStatus,
} from '@udyaibase/utils/leads';
import { notify } from '@/components/Toast';
import { listLeadsAction, recordLeadExportAction, updateLeadAction, type LeadRow } from './actions';

const dateText = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

type View = 'open' | LeadStatus | 'all';
const VIEWS: { id: View; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'NEW', label: 'New' },
  { id: 'WON', label: 'Won' },
  { id: 'DECLINED', label: 'Declined' },
  { id: 'all', label: 'All' },
];
const STATUS_STYLE: Record<LeadStatus, string> = {
  NEW: 'bg-brand/10 text-brand',
  CONTACTED: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300',
  IN_PROGRESS: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300',
  WON: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300',
  DECLINED: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400',
};

/** A label for one of the form's choices; an unknown value is shown as it is, never dropped. */
const pick = (opts: { label: Record<string, string> }, v: unknown) => (typeof v === 'string' && v ? opts.label[v] ?? v : '');
const one = (v: unknown) => (typeof v === 'string' ? v : '');

/** The form's answers as label and value pairs, in reading order. */
function answers(row: LeadRow): [string, string][] {
  const d = row.details;
  const list: [string, string][] = row.kind === 'PARTNER'
    ? [['Kind', pick(PARTNER_TYPES, d.partnerType)], ['Budget', pick(BUDGET_RANGES, d.budget)], ['When', pick(TIMELINES, d.timeline)]]
    : [['Feature on', pick(STORY_CHANNELS, d.channel)], ['Stage', pick(STORY_STAGES, d.stage)], ['City', one(d.city)], ['One line', one(d.headline)], ['Proof or traction', one(d.traction)]];
  return list.filter(([, v]) => v);
}

/** One cell of a CSV file. A value that starts like a formula gets a leading quote mark, so a spreadsheet shows it as text. */
function csvCell(v: unknown): string {
  let t = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return `"${t.replace(/"/g, '""')}"`;
}

/** Leads from the public Partner and Story forms: read, sort, take on, note, export. */
export default function LeadsPage() {
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [total, setTotal] = useState(0);
  const [me, setMe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>('open');
  const [kind, setKind] = useState<'' | LeadKind>('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ status: LeadStatus; staffNote: string }>({ status: 'NEW', staffNote: '' });
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const res = await listLeadsAction();
    if (res.success) { setRows(res.rows); setTotal(res.total); setMe(res.me); setLoadError(''); } else setLoadError(res.error);
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const inView = (r: LeadRow, v: View) => (v === 'all' ? true : v === 'open' ? LEAD_OPEN_STATUSES.includes(r.status) : r.status === v);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.id, rows.filter((r) => inView(r, v.id)).length])) as Record<View, number>, [rows]);
  const byKind = useMemo(() => Object.fromEntries(LEAD_KINDS.map((k) => [k, rows.filter((r) => r.kind === k && r.status === 'NEW').length])) as Record<LeadKind, number>, [rows]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => inView(r, view) && (!kind || r.kind === kind)
      && (!q || [r.name, r.email, r.company, r.reference, r.message, one(r.details.headline)].some((t) => t.toLowerCase().includes(q))));
  }, [rows, view, kind, query]);

  const save = async (row: LeadRow, change: { status: LeadStatus; staffNote: string; assign?: 'me' | 'nobody' | 'keep' }, done: string) => {
    if (busy) return;
    setBusy(true); setFormError('');
    const res = await updateLeadAction(row.id, change);
    setBusy(false);
    if (!res.success) { if (editing === row.id) setFormError(res.error); else notify(res.error, 'error'); return; }
    notify(done, 'success');
    setEditing(null);
    await load();
  };

  const exportCsv = async () => {
    if (!shown.length || busy) return;
    setBusy(true);
    const logged = await recordLeadExportAction(shown.length, `${view}${kind ? ` ${kind}` : ''}${query.trim() ? ' search' : ''}`);
    setBusy(false);
    if (!logged.success) { notify(logged.error, 'error'); return; }
    const head = ['Reference', 'Form', 'Status', 'Sent', 'Name', 'Email', 'Phone', 'Role', 'Company', 'Website', 'Answers', 'Message', 'Links', 'Assigned to', 'Team note'];
    const lines = shown.map((r) => [
      r.reference, LEAD_KIND_LABEL[r.kind], LEAD_STATUS_LABEL[r.status], dateText(r.createdAt), r.name, r.email, r.phone ?? '', r.role ?? '', r.company, r.website ?? '',
      answers(r).map(([k, v]) => `${k}: ${v}`).join(' | '), r.message, Array.isArray(r.details.links) ? r.details.links.join(' ') : '', r.assignedToEmail ?? '', r.staffNote ?? '',
    ].map(csvCell).join(','));
    const blob = new Blob([`﻿${[head.map(csvCell).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `udyaibase-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    notify(`${shown.length} lead${shown.length === 1 ? '' : 's'} exported.`, 'success');
  };

  const filtering = !!kind || !!query.trim();

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-sora font-bold text-2xl text-navy dark:text-white">Leads</h1>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 max-w-3xl">
            Requests from the public “Partner with us” and “Feature your story” forms. Give each a status, take it on, and keep notes for the team.
            Reply by email; nothing is sent from here.
          </p>
        </div>
        <button type="button" onClick={exportCsv} disabled={!shown.length || busy} className="btn-outline text-sm inline-flex items-center gap-2 disabled:opacity-50">
          <Download className="h-4 w-4" aria-hidden /> Export {shown.length || ''} as CSV
        </button>
      </div>

      {!loading && !loadError && rows.length > 0 && (
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">Open</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{counts.open}</dd></div>
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">New partnership requests</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{byKind.PARTNER}</dd></div>
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">New stories</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{byKind.STORY}</dd></div>
          <div className="card p-4"><dt className="text-xs text-gray-500 dark:text-gray-400">Won</dt><dd className="font-sora font-bold text-2xl text-navy dark:text-white">{counts.WON}</dd></div>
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
          <label htmlFor="ld-search" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Search</label>
          <input id="ld-search" type="search" className="input-field text-sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="A name, a company, an email or LD-1234ABCD" />
        </div>
        <div>
          <label htmlFor="ld-kind" className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Form</label>
          <select id="ld-kind" className="input-field text-sm" value={kind} onChange={(e) => setKind(e.target.value as '' | LeadKind)}>
            <option value="">Both forms</option>
            {LEAD_KINDS.map((k) => <option key={k} value={k}>{LEAD_KIND_LABEL[k]}</option>)}
          </select>
        </div>
        {filtering && <button type="button" onClick={() => { setKind(''); setQuery(''); }} className="btn-outline text-sm">Clear</button>}
      </div>

      {total > rows.length && <p role="status" className="text-sm text-gray-600 dark:text-gray-400">Showing the newest {rows.length} of {total.toLocaleString('en-IN')}.</p>}

      {loading ? (
        <p role="status" className="card p-5 text-sm text-gray-600 dark:text-gray-400">Loading leads…</p>
      ) : loadError ? (
        <p role="alert" className="card p-5 text-sm text-red-600 dark:text-red-400">{loadError}</p>
      ) : shown.length === 0 ? (
        <p className="card p-5 text-sm text-gray-600 dark:text-gray-400">
          {rows.length === 0 ? 'No leads yet. They appear here as soon as someone sends one of the two forms.'
            : filtering ? 'Nothing matches these filters.' : view === 'open' ? 'Nothing is open.' : 'Nothing here yet.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((row) => {
            const expanded = open === row.id || editing === row.id;
            const links = Array.isArray(row.details.links) ? row.details.links : [];
            return (
              <li key={row.id} className="card p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-navy dark:text-white break-words">
                      {row.company} <span className="ml-1 text-xs font-normal text-gray-500 dark:text-gray-400">{row.reference}</span>
                    </p>
                    <p className="text-sm text-gray-700 dark:text-gray-300 mt-0.5 break-words">{row.name}{row.role ? `, ${row.role}` : ''} · {row.email}{row.phone ? ` · ${row.phone}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded px-2 py-1 text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">{LEAD_KIND_LABEL[row.kind]}</span>
                    <span className={`rounded px-2 py-1 text-xs font-semibold ${STATUS_STYLE[row.status]}`}>{LEAD_STATUS_LABEL[row.status]}</span>
                  </div>
                </div>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                  <span>Sent {dateText(row.createdAt)}</span>
                  {row.resubmissions > 0 && <><span aria-hidden>·</span><span>Same request sent again {row.resubmissions} time{row.resubmissions === 1 ? '' : 's'}</span></>}
                  {row.assignedToEmail && <><span aria-hidden>·</span><span className="font-semibold text-gray-700 dark:text-gray-300">With {row.assignedToEmail === me ? 'you' : row.assignedToEmail}</span></>}
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 text-sm">
                  {answers(row).slice(0, expanded ? 99 : 3).map(([k, v]) => (
                    <div key={k} className={k === 'One line' || k === 'Proof or traction' ? 'sm:col-span-2 lg:col-span-3' : ''}>
                      <dt className="text-xs text-gray-500 dark:text-gray-400">{k}</dt>
                      <dd className="text-gray-800 dark:text-gray-200 whitespace-pre-line break-words">{v}</dd>
                    </div>
                  ))}
                </dl>

                {expanded && (
                  <>
                    <div>
                      <p className="text-xs text-gray-500 dark:text-gray-400">{row.kind === 'STORY' ? 'The story' : 'Message'}</p>
                      <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line break-words">{row.message}</p>
                    </div>
                    {(row.website || links.length > 0) && (
                      <div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">Web addresses they gave <span className="text-gray-400">(typed by the sender, not checked by us; open with care)</span></p>
                        <ul className="mt-1 space-y-0.5 text-sm">
                          {[row.website, ...links].filter(Boolean).map((href) => (
                            <li key={href as string}><a href={href as string} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline break-all">{href}</a></li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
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
                      <select id={`st-${row.id}`} className="input-field text-sm" value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as LeadStatus })}>
                        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{LEAD_STATUS_LABEL[s]}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`nt-${row.id}`} className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Team note <span className="font-normal text-gray-500">(private; optional)</span></label>
                      <textarea id={`nt-${row.id}`} rows={3} maxLength={LEAD_LIMITS.note} className="input-field text-sm" value={draft.staffNote} onChange={(e) => setDraft({ ...draft, staffNote: e.target.value })} placeholder="What was agreed, next step, who spoke to them." />
                    </div>
                    {formError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{formError}</p>}
                    <div className="flex gap-2">
                      <button type="button" disabled={busy} onClick={() => save(row, { ...draft, assign: 'keep' }, `${row.reference} saved.`)} className="btn-brand text-sm disabled:opacity-50">{busy ? 'Saving…' : 'Save'}</button>
                      <button type="button" onClick={() => { setEditing(null); setFormError(''); }} className="btn-outline text-sm">Cancel</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => setOpen(expanded ? null : row.id)} className="btn-outline text-sm" aria-expanded={expanded}>{expanded ? 'Show less' : 'Read it all'}</button>
                    <button type="button" onClick={() => { setEditing(row.id); setFormError(''); setDraft({ status: row.status, staffNote: row.staffNote ?? '' }); }} className="btn-brand text-sm">Set status and note</button>
                    {row.status === 'NEW' && <button type="button" disabled={busy} onClick={() => save(row, { status: 'CONTACTED', staffNote: row.staffNote ?? '', assign: 'keep' }, `${row.reference} marked contacted.`)} className="btn-outline text-sm disabled:opacity-50">Mark contacted</button>}
                    {row.assignedToEmail === me
                      ? <button type="button" disabled={busy} onClick={() => save(row, { status: row.status, staffNote: row.staffNote ?? '', assign: 'nobody' }, `${row.reference} is unassigned.`)} className="btn-outline text-sm disabled:opacity-50">Hand it back</button>
                      : <button type="button" disabled={busy} onClick={() => save(row, { status: row.status, staffNote: row.staffNote ?? '', assign: 'me' }, `${row.reference} is with you.`)} className="btn-outline text-sm disabled:opacity-50">Take it on</button>}
                    <a href={`mailto:${encodeURIComponent(row.email).replace(/%40/g, '@')}?subject=${encodeURIComponent(`Your ${row.kind === 'PARTNER' ? 'partnership request' : 'story'} ${row.reference}`)}`} className="btn-outline text-sm">Email them</a>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
