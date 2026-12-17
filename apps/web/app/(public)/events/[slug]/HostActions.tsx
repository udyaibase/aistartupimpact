'use client';

import { useEffect, useId, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { useUser } from '@/components/UserProvider';

/**
 * "Contact host" and "Follow" on the public event page. Each button opens a short form right under it.
 * Contact emails the host (who can reply straight to the visitor); the host's address is never shown.
 * Follow asks for an email, sends a confirmation, and after that one email per new event from this host.
 */
export default function HostActions({ slug, hostName }: { slug: string; hostName: string }) {
  const uid = useId();
  const [open, setOpen] = useState<'contact' | 'follow' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ contact?: boolean; follow?: boolean }>({});
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');

  // Signed in: Follow is one press with the account's own email, and the button shows "Following" afterwards.
  const { user } = useUser();
  const [following, setFollowing] = useState(false);
  const [followNote, setFollowNote] = useState('');
  useEffect(() => {
    if (!user) return;
    let alive = true;
    fetch(`/api/events/${encodeURIComponent(slug)}/follow-host`).then((r) => r.json()).then((d) => { if (alive) setFollowing(d?.following === true); }).catch(() => {});
    return () => { alive = false; };
  }, [user, slug]);
  const quickFollow = async () => {
    setBusy(true); setError(''); setFollowNote(''); setOpen(null);
    try {
      const r = await fetch(`/api/events/${encodeURIComponent(slug)}/follow-host`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(following ? { unfollow: true } : {}) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setFollowNote(d.error || 'Something went wrong. Please try again.');
      else if (typeof d.following === 'boolean') { setFollowing(d.following); setFollowNote(d.following ? `You’ll get an email when ${hostName} publishes a new event.` : `You no longer follow ${hostName}.`); }
      else setFollowNote('Check your inbox and confirm to start following.');
    } catch { setFollowNote('You seem to be offline.'); }
    setBusy(false);
  };

  const tabBase = 'flex w-full items-center justify-center h-11 rounded-md border text-sm font-semibold font-jakarta transition-colors';
  const filled = 'border-gray-900 bg-gray-900 text-white hover:bg-gray-800 dark:border-white dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100';
  const outline = 'border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800';
  // Follow is the filled button; Contact host is the outlined one. An open form marks its button with a ring.
  const ring = (on: boolean) => (on ? ' ring-2 ring-brand/30 ring-offset-1 dark:ring-offset-gray-900' : '');
  const input = 'w-full min-h-[44px] px-3 py-2.5 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm font-jakarta text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand/25 focus:border-brand';
  const submit = 'inline-flex items-center justify-center gap-2 h-11 px-5 rounded-md bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold font-jakarta disabled:opacity-60';
  const toggle = (which: 'contact' | 'follow') => { setError(''); setOpen(open === which ? null : which); };

  const send = async (which: 'contact' | 'follow') => {
    setBusy(true); setError('');
    try {
      const r = await fetch(`/api/events/${encodeURIComponent(slug)}/${which === 'contact' ? 'contact' : 'follow-host'}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(which === 'contact' ? { name, email, message, website } : { email, website }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) setError(d.error || 'Something went wrong. Please try again.');
      else { setDone((p) => ({ ...p, [which]: true })); if (which === 'contact') setMessage(''); }
    } catch { setError('You seem to be offline.'); }
    setBusy(false);
  };

  // Bots fill every field; people never see this one.
  const trap = <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} className="hidden" name="website" />;

  return (
    <div className="font-jakarta">
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" aria-expanded={open === 'contact'} aria-controls={`${uid}-contact`} onClick={() => toggle('contact')} className={`${tabBase} ${outline}${ring(open === 'contact')}`}>Contact host</button>
        {user ? (
          <button type="button" aria-pressed={following} disabled={busy} onClick={() => void quickFollow()} className={`${tabBase} gap-1.5 disabled:opacity-60 ${following ? outline : filled}`}>
            {following ? <><Check className="w-4 h-4 text-green-600" aria-hidden />Following</> : 'Follow'}
          </button>
        ) : (
          <button type="button" aria-expanded={open === 'follow'} aria-controls={`${uid}-follow`} onClick={() => toggle('follow')} className={`${tabBase} ${filled}${ring(open === 'follow')}`}>Follow</button>
        )}
      </div>
      {user && followNote && <p role="status" className="mt-2.5 text-xs text-gray-600 dark:text-gray-400">{followNote}</p>}

      {open === 'contact' && (
        <div id={`${uid}-contact`} className="mt-3.5">
          {done.contact ? (
            <p role="status" className="text-sm text-gray-700 dark:text-gray-300">Sent. {hostName} will reply to you by email.</p>
          ) : (
            <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); void send('contact'); }}>
              {user ? (
                <p className="text-[13px] text-gray-600 dark:text-gray-400">Sending as <span className="font-semibold text-gray-900 dark:text-white">{user.name}</span> ({user.email})</p>
              ) : (
                <>
                <label className="sr-only" htmlFor={`${uid}-name`}>Your name</label>
                <input id={`${uid}-name`} required minLength={2} maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={input} />
                <label className="sr-only" htmlFor={`${uid}-cemail`}>Your email</label>
                <input id={`${uid}-cemail`} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" className={input} />
                </>
              )}
              <label className="sr-only" htmlFor={`${uid}-message`}>Your message</label>
              <textarea id={`${uid}-message`} required minLength={20} maxLength={1000} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={`Your question for ${hostName}`} className={`${input} resize-y`} />
              {trap}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <button type="submit" disabled={busy} className={submit}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Send message</button>
              <p className="text-xs text-gray-500 dark:text-gray-400">Your name, email and message go to the host so they can reply. We don’t keep a copy of your message.</p>
            </form>
          )}
        </div>
      )}

      {!user && open === 'follow' && (
        <div id={`${uid}-follow`} className="mt-3.5">
          {done.follow ? (
            <p role="status" className="text-sm text-gray-700 dark:text-gray-300">Check your inbox and confirm. After that we’ll email you when {hostName} publishes a new event.</p>
          ) : (
            <form className="flex flex-col gap-2.5" onSubmit={(e) => { e.preventDefault(); void send('follow'); }}>
              <label htmlFor={`${uid}-femail`} className="text-sm font-semibold text-gray-900 dark:text-white">Get an email when {hostName} publishes a new event</label>
              <input id={`${uid}-femail`} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" className={input} />
              {trap}
              {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
              <button type="submit" disabled={busy} className={submit}>{busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />} Follow</button>
              <p className="text-xs text-gray-500 dark:text-gray-400">One email per new event. Stop any time.</p>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
