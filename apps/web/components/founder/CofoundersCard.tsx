'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Loader2, Send, Users } from 'lucide-react';
import { getCofoundersAction, inviteCofounderAction, relinkCofounderAction, removeCofounderAction, type CofounderOption, type CofounderRow } from '@/app/founder/startups/cofounder-actions';

/**
 * Owner only: link a co-founder listed on the startup to their own founder account, so their name on the public
 * page links to their founder page. They confirm from a link we email them.
 */
export default function CofoundersCard({ startupId, startupName, initial }: { startupId: string; startupName: string; initial: { options: CofounderOption[]; links: CofounderRow[] } }) {
  // People are chosen by their place in the Founders list, not by name: two founders can share a name.
  const [options, setOptions] = useState(initial.options);
  const [links, setLinks] = useState(initial.links);
  const [pos, setPos] = useState<number | null>(initial.options[0]?.pos ?? null);
  const [relinkTo, setRelinkTo] = useState<Record<string, number>>({});
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');

  const reload = async () => {
    const next = await getCofoundersAction(startupId);
    setOptions(next.options);
    setLinks(next.links);
    setPos((current) => (next.options.some((o) => o.pos === current) ? current : next.options[0]?.pos ?? null));
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('send'); setError(''); setNote('');
    if (pos === null) { setBusy(null); return; }
    const r = await inviteCofounderAction(startupId, pos, email);
    if (!r.success) { setBusy(null); setError(r.error); return; }
    const sentTo = email.trim().toLowerCase();
    setEmail('');
    await reload();
    setBusy(null);
    setNote(`Link sent to ${sentTo}. Nothing changes on your page until they confirm.`);
  };

  const remove = async (link: CofounderRow) => {
    setBusy(link.id); setError(''); setNote('');
    const r = await removeCofounderAction(link.id);
    if (!r.success) { setBusy(null); setError(r.error); return; }
    await reload();
    setBusy(null);
    setNote(link.status === 'PENDING' ? 'Link cancelled.' : `${link.name} is no longer linked.`);
  };

  const relink = async (link: CofounderRow) => {
    const target = relinkTo[link.id] ?? options[0]?.pos;
    if (target === undefined) return;
    setBusy(link.id); setError(''); setNote('');
    const r = await relinkCofounderAction(link.id, target);
    if (!r.success) { setBusy(null); setError(r.error); return; }
    await reload();
    setBusy(null);
    setNote('Link updated.');
  };

  return (
    <div className="card -mx-4 sm:mx-0 rounded-none sm:rounded-[14px] border-x-0 sm:border-x px-4 py-5 sm:p-6">
      <h2 className="flex items-center gap-2 font-sora font-bold text-sm text-navy dark:text-white mb-1">
        <Users className="w-4 h-4" aria-hidden /> Link co-founders
      </h2>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
        Connect a co-founder listed on {startupName} to their own founder account. Once they confirm, their name on your public page links to their founder page. It doesn’t let them edit this listing; use <Link href="/founder/team" className="font-semibold text-brand hover:underline">Team</Link> for that.
      </p>

      {links.length > 0 && (
        <ul className="mb-4 divide-y divide-gray-100 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-800">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5">
              <div className="min-w-0 text-sm">
                <p className="font-semibold text-gray-900 dark:text-white">{l.name}</p>
                <p className="text-gray-600 dark:text-gray-400">
                  {l.status === 'ACCEPTED'
                    ? <>Linked{l.handle ? <> to <Link href={`/founders/${l.handle}`} target="_blank" className="text-brand hover:underline">/founders/{l.handle}</Link></> : ''}</>
                    : <>Waiting for {l.toEmail} to confirm. Expires {new Date(l.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}.</>}
                </p>
                {l.missing && (
                  <div className="mt-1.5">
                    <p className="text-amber-700 dark:text-amber-400">“{l.name}” is no longer in your Founders section, so this link shows nowhere.</p>
                    {options.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <label htmlFor={`relink-${l.id}`} className="text-gray-700 dark:text-gray-300">Renamed them? Link to</label>
                        <select id={`relink-${l.id}`} value={relinkTo[l.id] ?? options[0].pos} onChange={(e) => setRelinkTo((m) => ({ ...m, [l.id]: Number(e.target.value) }))} className="h-10 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-2 text-sm text-gray-900 dark:text-white">
                          {options.map((o) => <option key={o.pos} value={o.pos}>{o.label}</option>)}
                        </select>
                        <button type="button" onClick={() => relink(l)} disabled={!!busy} className="min-h-[40px] rounded-lg border border-gray-300 dark:border-gray-700 px-3 text-[13px] font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-60">Update link</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => remove(l)} disabled={!!busy} className="min-h-[40px] shrink-0 rounded-lg border border-gray-300 dark:border-gray-700 px-3 text-[13px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
                {busy === l.id ? 'Working…' : l.status === 'PENDING' ? 'Cancel' : 'Remove link'}
              </button>
            </li>
          ))}
        </ul>
      )}

      {options.length === 0 ? (
        <p className="text-sm text-gray-600 dark:text-gray-400">
          {links.length > 0 ? 'Everyone else in your Founders section is linked or has a link waiting.' : 'Add your co-founders in the Founders section above and save. Then you can link them here.'}
        </p>
      ) : (
        <form onSubmit={send} className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_1fr_auto]">
          <div>
            <label htmlFor="cofounderName" className="sr-only">Co-founder</label>
            <select id="cofounderName" value={pos ?? ''} onChange={(e) => setPos(Number(e.target.value))} className="h-11 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 text-sm text-gray-900 dark:text-white">
              {options.map((o) => <option key={o.pos} value={o.pos}>{o.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="cofounderEmail" className="sr-only">Their email</label>
            <input id="cofounderEmail" type="email" inputMode="email" autoComplete="off" required value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="Their email"
              className="h-11 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3.5 text-gray-900 dark:text-white focus:border-transparent focus:ring-2 focus:ring-brand" />
          </div>
          <button type="submit" disabled={!!busy || !email.trim()} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-4 text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
            {busy === 'send' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />} Send link
          </button>
        </form>
      )}

      {note && <p role="status" className="mt-3 text-sm text-green-700 dark:text-green-400">{note}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
    </div>
  );
}
