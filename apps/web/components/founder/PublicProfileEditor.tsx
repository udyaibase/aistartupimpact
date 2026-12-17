'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, CheckCircle2, Copy, ExternalLink, EyeOff, Loader2, X } from 'lucide-react';
import {
  CITY_MAX, EXPERTISE_ITEM_MAX, EXPERTISE_MAX_ITEMS, HANDLE_MAX, HEADLINE_MAX, OPEN_TO, founderPath, handleProblem, toHandle,
} from '@/lib/founder/handle';
import { leaveCofounderAction, myCofounderLinksAction } from '@/app/founder/startups/cofounder-actions';

interface Form {
  handle: string; headline: string; role: string; city: string; bio: string;
  expertise: string[]; linkedin: string; twitter: string; website: string;
  github: string; company: string; previousCompany: string; openTo: string[];
}
const EMPTY: Form = { handle: '', headline: '', role: '', city: '', bio: '', expertise: [], linkedin: '', twitter: '', website: '', github: '', company: '', previousCompany: '', openTo: [] };
const BIO_MAX = 1000;

const field = 'w-full min-h-[44px] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20';
const label = 'mb-1.5 block text-sm font-semibold text-gray-900 dark:text-white';
const hint = 'mt-1 text-[13px] text-gray-500 dark:text-gray-400';

/**
 * The founder's public page (/founders/<handle>): the fields it shows, edited in one place. Says plainly whether
 * the page is live, and why not when it isn't.
 */
export default function PublicProfileEditor() {
  const [form, setForm] = useState<Form>(EMPTY);
  const [name, setName] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [visible, setVisible] = useState(true);
  const [live, setLive] = useState(false);
  const [takenDown, setTakenDown] = useState<{ reason: string | null } | null>(null);
  const [savedHandle, setSavedHandle] = useState('');
  const [topic, setTopic] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const noteRef = useRef<HTMLDivElement>(null);
  // Startups they confirmed co-founding (linked by that startup's owner). They can take themselves off.
  const [cofounded, setCofounded] = useState<{ id: string; startupName: string }[]>([]);
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => { myCofounderLinksAction().then(setCofounded).catch(() => {}); }, []);
  const leave = async (id: string) => {
    setLeaving(id);
    const r = await leaveCofounderAction(id);
    setLeaving(null);
    if (r.success) setCofounded((list) => list.filter((c) => c.id !== id)); else setError(r.error);
  };

  const load = async () => {
    try {
      const res = await fetch('/api/founder/public-profile');
      const data = await res.json();
      if (!data.success) throw new Error();
      const p = data.profile;
      setForm({
        handle: p.handle ?? '', headline: p.headline ?? '', role: p.role ?? '', city: p.city ?? '', bio: p.bio ?? '',
        expertise: Array.isArray(p.expertise) ? p.expertise : [], linkedin: p.linkedin ?? '', twitter: p.twitter ?? '', website: p.website ?? '',
        github: p.github ?? '', company: p.company ?? '', previousCompany: p.previousCompany ?? '', openTo: Array.isArray(p.openTo) ? p.openTo : [],
      });
      setName(p.name ?? '');
      setSavedHandle(p.handle ?? '');
      setVisible(data.visible !== false);
      setLive(!!data.live);
      setTakenDown(data.takenDown ?? null);
      setState('ready');
    } catch {
      setState('error');
    }
  };
  useEffect(() => { load(); }, []);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => { setForm((f) => ({ ...f, [key]: value })); setDone(false); };

  const addTopic = () => {
    const item = topic.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, EXPERTISE_ITEM_MAX);
    setTopic('');
    if (!item || form.expertise.length >= EXPERTISE_MAX_ITEMS) return;
    if (form.expertise.some((e) => e.toLowerCase() === item.toLowerCase())) return;
    set('expertise', [...form.expertise, item]);
  };

  const handle = toHandle(form.handle);
  const handleIssue = form.handle ? handleProblem(handle) : 'Choose a profile address.';

  // Free or taken, shown while typing (a short pause after the last key). Their own current address is not asked
  // about. Saving checks again, so this is a hint and never the final word.
  const [avail, setAvail] = useState<{ handle: string; state: 'checking' | 'free' | 'taken' | 'unknown' }>({ handle: '', state: 'unknown' });
  useEffect(() => {
    if (state !== 'ready' || handleIssue || !handle || handle === savedHandle) return;
    let off = false;
    setAvail({ handle, state: 'checking' });
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/founder/public-profile/handle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handle }) });
        const data = await res.json();
        if (off) return;
        setAvail({ handle, state: res.ok && data.success ? (data.available ? 'free' : 'taken') : 'unknown' });
      } catch { if (!off) setAvail({ handle, state: 'unknown' }); }
    }, 450);
    return () => { off = true; clearTimeout(timer); };
  }, [handle, handleIssue, savedHandle, state]);
  const availNow = !handleIssue && handle !== savedHandle && avail.handle === handle ? avail.state : null;

  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`https://udyaibase.com${founderPath(savedHandle)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the browser refused; the link is still on screen to select */ }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setDone(false);
    if (handleIssue) { setError(`Profile address: ${handleIssue}`); noteRef.current?.focus(); return; }
    if (availNow === 'taken') { setError('That profile address is taken. Try another.'); noteRef.current?.focus(); return; }
    setSaving(true);
    try {
      const res = await fetch('/api/founder/public-profile', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, handle }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { setError(data.error || 'Couldn’t save. Please try again.'); return; }
      setDone(true);
      await load();
    } catch {
      setError('Couldn’t save. Check your connection and try again.');
    } finally {
      setSaving(false);
      requestAnimationFrame(() => noteRef.current?.focus());
    }
  };

  if (state === 'loading') return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-brand" aria-label="Loading" /></div>;
  if (state === 'error') {
    return (
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 text-sm text-gray-700 dark:text-gray-300">
        Couldn’t load your public page details. <button type="button" onClick={() => { setState('loading'); load(); }} className="font-semibold text-brand hover:underline">Try again</button>
      </div>
    );
  }

  return (
    <form onSubmit={save} noValidate className="max-w-3xl space-y-5">
      {/* Where the page stands */}
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5">
        {live ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
              <CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden /> Your public page is live
            </p>
            <Link href={founderPath(savedHandle)} target="_blank" className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-gray-300 dark:border-gray-700 px-3 text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800">
              View page <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </div>
        ) : (
          <div className="flex items-start gap-2.5">
            <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden />
            <div className="text-sm text-gray-700 dark:text-gray-300">
              <p className="font-semibold text-gray-900 dark:text-white">Your public page isn’t live yet</p>
              {takenDown ? (
                <p className="mt-0.5">Our team took it down{takenDown.reason ? `: ${takenDown.reason}` : ' after a review.'} <Link href="/founder/support" className="font-semibold text-brand hover:underline">Contact Support</Link> if you think this is a mistake.</p>
              ) : visible ? (
                <p className="mt-0.5">It goes live by itself once your startup or AI tool is approved, or a story of yours is published. You can fill it in now.</p>
              ) : (
                <p className="mt-0.5">You’ve turned off “Show my profile publicly” in <Link href="/founder/settings" className="font-semibold text-brand hover:underline">Settings</Link>. Turn it on to have a public page.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 space-y-5">
        <div>
          <label htmlFor="pp-handle" className={label}>Profile address</label>
          {/* Only the part the founder chooses goes in the box; the full link is shown under it. */}
          <input id="pp-handle" value={form.handle} onChange={(e) => set('handle', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, HANDLE_MAX))}
            autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="your-name" aria-describedby="pp-handle-link pp-handle-hint" aria-invalid={!!(form.handle && handleIssue) || availNow === 'taken'}
            className={field} />
          <p id="pp-handle-link" className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-500 dark:text-gray-400">
            <span className="break-all">udyaibase.com/founders/<span className="font-medium text-gray-900 dark:text-white">{handle || 'your-name'}</span></span>
            {/* Copying is offered only for the saved address of a page that is live, so a copied link always opens. */}
            {live && handle && handle === savedHandle && (
              <button type="button" onClick={copyLink} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800">
                {copied ? <><Check className="h-3.5 w-3.5" aria-hidden /> Copied</> : <><Copy className="h-3.5 w-3.5" aria-hidden /> Copy link</>}
              </button>
            )}
          </p>
          <p id="pp-handle-hint" role="status" className={hint}>
            {form.handle && handleIssue ? <span className="text-red-600 dark:text-red-400">{handleIssue}</span>
              : availNow === 'checking' ? <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Checking…</span>
              : availNow === 'free' ? <span className="inline-flex items-center gap-1.5 font-medium text-green-700 dark:text-green-400"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> {handle} is available. Your old address will keep working.</span>
              : availNow === 'taken' ? <span className="font-medium text-red-600 dark:text-red-400">{handle} is taken. Try another.</span>
              : 'Letters, numbers and hyphens. If you change it, the old address keeps working.'}
          </p>
        </div>

        <div>
          <label htmlFor="pp-headline" className={label}>Headline <span className="font-normal text-gray-500">Optional</span></label>
          <input id="pp-headline" value={form.headline} onChange={(e) => set('headline', e.target.value.slice(0, HEADLINE_MAX))} placeholder="Building voice AI for Indian languages" className={field} />
          <p className={hint}>One line under your name{name ? `, ${name}` : ''}. {form.headline.length} / {HEADLINE_MAX}</p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="pp-role" className={label}>Role <span className="font-normal text-gray-500">Optional</span></label>
            <input id="pp-role" value={form.role} onChange={(e) => set('role', e.target.value.slice(0, 100))} placeholder="Co-founder and CEO" className={field} />
          </div>
          <div>
            <label htmlFor="pp-city" className={label}>City <span className="font-normal text-gray-500">Optional</span></label>
            <input id="pp-city" value={form.city} onChange={(e) => set('city', e.target.value.slice(0, CITY_MAX))} placeholder="Bengaluru" className={field} />
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label htmlFor="pp-company" className={label}>Company <span className="font-normal text-gray-500">Optional</span></label>
            <input id="pp-company" value={form.company} onChange={(e) => set('company', e.target.value.slice(0, 100))} placeholder="Your startup’s name" className={field} />
            <p className={hint}>Shown when you have no approved startup here yet. Once you do, its name and page are used.</p>
          </div>
          <div>
            <label htmlFor="pp-prev" className={label}>Previously at <span className="font-normal text-gray-500">Optional</span></label>
            <input id="pp-prev" value={form.previousCompany} onChange={(e) => set('previousCompany', e.target.value.slice(0, 100))} placeholder="Where you worked before" className={field} />
          </div>
        </div>

        <fieldset>
          <legend className={label}>Open to <span className="font-normal text-gray-500">Optional</span></legend>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(OPEN_TO) as (keyof typeof OPEN_TO)[]).map((key) => {
              const on = form.openTo.includes(key);
              return (
                <label key={key} className={`inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium ${on ? 'border-gray-900 dark:border-white bg-gray-900 dark:bg-white text-white dark:text-gray-900' : 'border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                  <input type="checkbox" checked={on} onChange={() => set('openTo', on ? form.openTo.filter((k) => k !== key) : [...form.openTo, key])} className="sr-only" />
                  {OPEN_TO[key]}
                </label>
              );
            })}
          </div>
          <p className={hint}>Tells visitors what you welcome contact about. They reach you through your links; your email is never shown.</p>
        </fieldset>

        <div>
          <label htmlFor="pp-bio" className={label}>About <span className="font-normal text-gray-500">Optional</span></label>
          <textarea id="pp-bio" rows={5} value={form.bio} onChange={(e) => set('bio', e.target.value.slice(0, BIO_MAX))}
            placeholder="What you’re building, what you did before, and what you care about." className={`${field} resize-y leading-relaxed`} />
          <p className={hint}>A few sentences help people and search engines find you. {form.bio.length.toLocaleString('en-IN')} / {BIO_MAX.toLocaleString('en-IN')}</p>
        </div>

        <div>
          <label htmlFor="pp-topic" className={label}>Areas of expertise <span className="font-normal text-gray-500">Optional</span></label>
          {form.expertise.length > 0 && (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {form.expertise.map((item) => (
                <li key={item} className="inline-flex items-center gap-1 rounded-full bg-gray-100 dark:bg-gray-800 py-1 pl-3 pr-1 text-[13px] font-medium text-gray-800 dark:text-gray-200">
                  {item}
                  <button type="button" onClick={() => set('expertise', form.expertise.filter((e) => e !== item))} aria-label={`Remove ${item}`}
                    className="flex h-6 w-6 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white">
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex gap-2">
            <input id="pp-topic" value={topic} onChange={(e) => setTopic(e.target.value.slice(0, EXPERTISE_ITEM_MAX))}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTopic(); } }}
              disabled={form.expertise.length >= EXPERTISE_MAX_ITEMS} placeholder="Speech recognition" className={field} />
            <button type="button" onClick={addTopic} disabled={!topic.trim() || form.expertise.length >= EXPERTISE_MAX_ITEMS}
              className="min-h-[44px] shrink-0 rounded-[10px] border border-gray-300 dark:border-gray-700 px-4 text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">Add</button>
          </div>
          <p className={hint}>Up to {EXPERTISE_MAX_ITEMS}. Press Enter after each one.</p>
        </div>

        <fieldset className="space-y-3">
          <legend className={label}>Links <span className="font-normal text-gray-500">Optional</span></legend>
          {([['linkedin', 'LinkedIn', 'https://www.linkedin.com/in/you'], ['twitter', 'X (Twitter)', 'https://x.com/you'], ['github', 'GitHub', 'https://github.com/you'], ['website', 'Website', 'https://example.com']] as const).map(([key, text, ph]) => (
            <div key={key} className="grid gap-1.5 sm:grid-cols-[8rem_1fr] sm:items-center">
              <label htmlFor={`pp-${key}`} className="text-sm text-gray-700 dark:text-gray-300">{text}</label>
              <input id={`pp-${key}`} type="url" inputMode="url" value={form[key]} onChange={(e) => set(key, e.target.value.trim())} placeholder={ph} className={field} />
            </div>
          ))}
        </fieldset>
      </div>

      {cofounded.length > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Startups you co-founded</h2>
          <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400">Linked by the startup’s owner and confirmed by you. They show on your public page.</p>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-800">
            {cofounded.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-2">
                <span className="text-sm font-medium text-gray-900 dark:text-white">{c.startupName}</span>
                <button type="button" onClick={() => leave(c.id)} disabled={leaving === c.id} className="min-h-[40px] rounded-lg border border-gray-300 dark:border-gray-700 px-3 text-[13px] font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
                  {leaving === c.id ? 'Removing…' : 'Remove me'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div ref={noteRef} tabIndex={-1} aria-live="polite" className="focus:outline-none">
        {error && <p role="alert" className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-3 py-2.5 text-sm text-red-700 dark:text-red-300">{error}</p>}
        {done && !error && <p className="flex items-center gap-2 text-sm font-medium text-green-700 dark:text-green-400"><CheckCircle2 className="h-4 w-4" aria-hidden /> Saved.</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving} aria-busy={saving} className="btn-brand gap-2 disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {saving ? 'Saving…' : 'Save public page'}
        </button>
        <p className="text-[13px] text-gray-500 dark:text-gray-400">Your name and photo come from the Profile tab. Your email and phone are never shown.</p>
      </div>
    </form>
  );
}
