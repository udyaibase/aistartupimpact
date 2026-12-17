'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, BellRing, Check, Loader2 } from 'lucide-react';
import { useUser } from '@/components/UserProvider';

/**
 * Follow a startup: "tell me when it posts, hires or raises". Signed in, it is one tap, with a note saying what
 * they'll get and a way to follow without the email. Signed out, it asks them to sign in; when they come back signed
 * in, the follow they asked for is made for them, so they don't have to press Follow again.
 * The wording here matches FOLLOW_CONSENT in lib/startups/follow.ts (TOOL_FOLLOW_CONSENT in lib/tools/follow.ts for an
 * AI tool), which is what gets stored with the follow. The same button follows either; `kind` says which.
 */
const INTENT_KEY = 'ub-follow-after-signin';
const INTENT_MINUTES = 30;

/** Remember, in this browser only, which startup they pressed Follow on before signing in. */
function rememberIntent(slug: string, kind: string) {
  try { localStorage.setItem(INTENT_KEY, JSON.stringify({ slug, kind, at: Date.now() })); } catch { /* private mode: they press Follow again */ }
}
/** True once, if they pressed Follow on this startup shortly before signing in. */
function takeIntent(slug: string, kind: string): boolean {
  try {
    const raw = localStorage.getItem(INTENT_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (saved?.slug !== slug || (saved.kind ?? 'startup') !== kind) return false;
    localStorage.removeItem(INTENT_KEY);
    return typeof saved.at === 'number' && Date.now() - saved.at < INTENT_MINUTES * 60_000;
  } catch {
    return false;
  }
}
/** 128, 1.2K, 34K. */
const compact = (n: number) => (n < 1000 ? String(n) : n < 10_000 ? `${(Math.floor(n / 100) / 10).toString()}K` : `${Math.floor(n / 1000)}K`);

export default function FollowButton({ slug, name, className = '', kind = 'startup', fill = false }: { slug: string; name: string; className?: string; /** Fill the width it is given, with the squarer corners of the buttons in a card (the tool page's side card). */ fill?: boolean; /** What is being followed: a startup (the default) or an AI tool. */ kind?: 'startup' | 'tool' }) {
  // What the weekly email is about, in the words used on the button's notes.
  const when = kind === 'tool' ? 'there’s news about it' : 'they post, hire or raise';
  const { user, signIn } = useUser();
  const [following, setFollowing] = useState(false);
  const [emailUpdates, setEmailUpdates] = useState(false);
  // Public follower count: the server sends a number only from 10 followers, so small counts are never shown.
  const [followers, setFollowers] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // What the small panel under the button is showing, if anything.
  const [panel, setPanel] = useState<null | 'followed' | 'unfollow' | 'signin'>(null);
  const [error, setError] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  // The panel hangs from the button's left edge, moved sideways by this many pixels when that would run off either
  // side of the screen (the button can sit anywhere in its row: left, middle or right).
  const [shift, setShift] = useState(0);
  useEffect(() => {
    if (!panel || !wrap.current) return;
    const r = wrap.current.getBoundingClientRect();
    const width = Math.min(288, window.innerWidth - 32);
    const left = Math.min(Math.max(r.left, 12), window.innerWidth - 12 - width);
    setShift(Math.round(left - r.left));
  }, [panel]);
  const api = `/api/${kind === 'tool' ? 'tools' : 'startups'}/${encodeURIComponent(slug)}/follow`;

  useEffect(() => {
    const stop = new AbortController();
    fetch(api, { signal: stop.signal }).then((r) => r.json()).then((d) => {
      // Never undo a follow made a moment ago (after signing in) with an answer that was asked for before it.
      setFollowing((cur) => !!user && (cur || !!d.following)); setEmailUpdates((cur) => !!user && (cur || !!d.emailUpdates));
      setFollowers(typeof d.followers === 'number' ? d.followers : null);
    }).catch(() => {});
    return () => stop.abort();
  }, [user, api]);

  useEffect(() => {
    if (!panel) return;
    const outside = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setPanel(null); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPanel(null); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [panel]);

  const call = async (method: 'POST' | 'DELETE' | 'PATCH', body?: object) => {
    setBusy(true); setError('');
    try {
      const res = await fetch(api, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.success === false) { setError(data.error || 'Something went wrong. Please try again.'); return null; }
      return data;
    } catch {
      setError('Check your connection and try again.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const press = async () => {
    if (!user) { setPanel(panel === 'signin' ? null : 'signin'); return; }
    if (following) { setPanel(panel === 'unfollow' ? null : 'unfollow'); return; }
    const done = await call('POST');
    if (done) { setFollowing(true); setEmailUpdates(true); setFollowers((n) => (n === null ? n : n + 1)); setPanel('followed'); }
  };

  const unfollow = async () => {
    const done = await call('DELETE');
    if (done) { setFollowing(false); setEmailUpdates(false); setFollowers((n) => (n === null ? n : Math.max(0, n - 1))); setPanel(null); }
  };

  const setEmails = async (on: boolean) => {
    const done = await call('PATCH', { emailUpdates: on });
    if (done) { setEmailUpdates(on); if (!on) setPanel(null); }
  };

  // Signed out: remember what they wanted, sign in, and come back to this page.
  const signInToFollow = () => {
    rememberIntent(slug, kind);
    signIn(window.location.pathname);
  };

  // Back from signing in: make the follow they asked for.
  const resumed = useRef(false);
  useEffect(() => {
    if (!user || resumed.current) return;
    resumed.current = true;
    if (!takeIntent(slug, kind)) return;
    void (async () => {
      const done = await call('POST');
      if (done) { setFollowing(true); setEmailUpdates(true); setPanel('followed'); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, slug]);

  const box = `absolute left-0 top-full z-dropdown mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 text-left shadow-xl font-jakarta`;
  const quiet = 'text-[13px] font-semibold text-gray-700 dark:text-gray-200 hover:underline disabled:opacity-50';

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <button type="button" onClick={press} disabled={busy} aria-pressed={following} aria-expanded={!!panel}
        title={following ? `You follow ${name}` : `Follow ${name}: a weekly email when ${when}`}
        className={`inline-flex h-10 items-center justify-center gap-1.5 ${fill ? 'w-full rounded-lg px-3' : 'rounded-full px-4 md:min-w-[124px] md:px-5'} md:h-10 text-sm font-semibold font-jakarta transition-colors disabled:opacity-60 ${
          following
            ? 'border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800'
            : 'bg-gray-900 dark:bg-white text-white dark:text-gray-900 hover:bg-gray-800 dark:hover:bg-gray-100'
        }`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : following ? <Check className="h-4 w-4" aria-hidden /> : <Bell className="h-4 w-4" aria-hidden />}
        {following ? 'Following' : 'Follow'}
        {followers !== null && (
          <span className={`ml-1 border-l pl-2 text-[13px] font-medium tabular-nums ${following ? 'border-gray-300 dark:border-gray-700 text-gray-600 dark:text-gray-400' : 'border-white/30 dark:border-gray-900/20 text-white/80 dark:text-gray-900/70'}`}>
            <span aria-hidden>{compact(followers)}</span><span className="sr-only">{followers.toLocaleString('en-IN')} followers</span>
          </span>
        )}
      </button>

      {panel === 'followed' && (
        <div role="status" className={box} style={{ left: shift }}>
          <p className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white"><BellRing className="h-4 w-4 text-green-600" aria-hidden /> You’re following {name}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-gray-600 dark:text-gray-400">We’ll email you once a week when {when}. Nothing in a quiet week.</p>
          <button type="button" onClick={() => setEmails(false)} disabled={busy} className={`mt-3 ${quiet}`}>Follow without emails</button>
        </div>
      )}

      {panel === 'unfollow' && (
        <div className={box} style={{ left: shift }}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Following {name}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-gray-600 dark:text-gray-400">
            {emailUpdates ? `You get a weekly email when ${when}.` : 'It’s in your list. You don’t get emails about it.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={unfollow} disabled={busy} className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-300 dark:border-gray-700 px-3 text-sm font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">Unfollow</button>
            <button type="button" onClick={() => setEmails(!emailUpdates)} disabled={busy} className={quiet}>{emailUpdates ? 'Stop the emails' : 'Email me updates'}</button>
          </div>
        </div>
      )}

      {panel === 'signin' && (
        <div className={box} style={{ left: shift }}>
          <p className="text-sm font-semibold text-gray-900 dark:text-white">Sign in to follow {name}</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-gray-600 dark:text-gray-400">Get one email a week when {when}. Nothing in a quiet week, and you can unfollow at any time.</p>
          <button type="button" onClick={signInToFollow} className="btn-brand mt-3 h-11 w-full">Sign in to follow</button>
        </div>
      )}

      {error && <p role="alert" className="absolute left-0 top-full mt-2 w-64 rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-[13px] text-red-700 dark:text-red-300">{error}</p>}
      
    </div>
  );
}
