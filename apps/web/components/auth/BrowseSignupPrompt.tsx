'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useUser } from '@/components/UserProvider';
import SignInModal from '@/components/auth/SignInModal';
import Logo from '@/components/Logo';

/**
 * Tool, startup, founder, job and event pages are for members, after a free taste: a signed-out visitor may open
 * FREE_VIEWS of them (any mix, opening the same one again is free). From the next one on, the page shows behind a
 * grey veil with a slight blur, with a card in the middle of the screen asking them to sign up or sign in. Either button opens that form; when they finish
 * they are back on the same page. The cross closes the card by leaving: back to where they came from, or to the list. It never shows the profile.
 *
 * Signed-in people never see it. Search-engine crawlers are let through, and the page itself is unchanged
 * underneath, so the profiles stay in search results.
 */
type Kind = 'tool' | 'startup' | 'founder' | 'job' | 'event';

/** How many profiles a signed-out visitor can open before the card appears, and for how long that count lasts. */
export const FREE_VIEWS = 3;
const FREE_DAYS = 30;
const VIEWS_KEY = 'ub:free-views';

/**
 * Counts this page against the free views. True when it may be shown: one of the first FREE_VIEWS different pages
 * in FREE_DAYS, or one already seen. A new page past the limit is not recorded, so it stays closed until they sign
 * in. No storage (private mode) counts as allowed: the card is a nudge, not a lock.
 */
export function freeViewAllowed(page: string, store: Pick<Storage, 'getItem' | 'setItem'> | null, now = Date.now()): boolean {
  if (!store) return true;
  try {
    const raw: unknown = JSON.parse(store.getItem(VIEWS_KEY) || '[]');
    const seen = (Array.isArray(raw) ? raw : []).filter((v): v is { p: string; t: number } =>
      !!v && typeof v.p === 'string' && typeof v.t === 'number' && now - v.t < FREE_DAYS * 86_400_000);
    if (seen.some((v) => v.p === page)) return true;
    if (seen.length >= FREE_VIEWS) return false;
    store.setItem(VIEWS_KEY, JSON.stringify([...seen, { p: page, t: now }]));
    return true;
  } catch {
    return true;
  }
}

const CRAWLER = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegram|linkedin|twitter|pinterest|embedly|lighthouse|pagespeed|headless/i;

/**
 * True once we are sure this is a person who is not signed in anywhere on the site: not to the website, not to the
 * hiring portal, not to the events portal, and not a search-engine crawler. False until that is known, so a
 * signed-in member never sees a sign-up card flash up.
 */
export function useSignedOutVisitor(): boolean {
  const { user, loading, likelySignedIn } = useUser();
  const [visitor, setVisitor] = useState(false);
  const signedIn = !!user || likelySignedIn === true;

  useEffect(() => {
    // Wait until we know who this is.
    if (loading || likelySignedIn === null) return;
    if (signedIn || CRAWLER.test(navigator.userAgent)) { setVisitor(false); return; }
    // Not signed in to the site, but maybe to the hiring or the events portal: those are members too.
    let cancelled = false;
    const inPortal = (url: string) => fetch(url).then((r) => r.json()).then((d) => d?.authenticated === true).catch(() => false);
    Promise.all([inPortal('/api/employer/session'), inPortal('/api/organizer/auth/session')]).then((portals) => {
      if (!cancelled) setVisitor(!portals.some(Boolean));
    });
    return () => { cancelled = true; };
  }, [loading, likelySignedIn, signedIn]);

  return visitor;
}

const LIST: Record<Kind, { href: string; things: string }> = {
  tool: { href: '/tools', things: 'AI tools' }, startup: { href: '/startups', things: 'startups' },
  founder: { href: '/founders', things: 'founder profiles' }, job: { href: '/jobs', things: 'AI jobs' }, event: { href: '/events', things: 'AI events' },
};

export default function BrowseSignupPrompt({ kind }: { kind: Kind }) {
  const visitor = useSignedOutVisitor();
  const router = useRouter();
  const page = usePathname();
  // Decided per page, after we know this is a signed-out visitor (so a member's views are never counted).
  const [walled, setWalled] = useState(false);
  useEffect(() => {
    if (!visitor || !page) { setWalled(false); return; }
    let store: Storage | null = null;
    try { store = window.localStorage; } catch { /* blocked */ }
    setWalled(!freeViewAllowed(page, store));
  }, [visitor, page]);

  if (!walled) return null;

  const { href: listHref, things } = LIST[kind];

  // Closing never shows the profile: it goes back to the page they came from on this site, or to the list.
  const leave = () => {
    let cameFromHere = false;
    try { cameFromHere = !!document.referrer && new URL(document.referrer).origin === window.location.origin && window.history.length > 1; } catch { /* no referrer */ }
    if (cameFromHere) router.back(); else router.push(listHref);
  };

  return <SignupCard things={things} onClose={leave} closeLabel="Close and go back" />;
}

/**
 * For cards opened by a click (Apply on a job, Register on an event): true when the card should be offered for
 * this item now, and it notes that it was. Once per item, and at most `max` times in one visit, so someone
 * applying to many jobs or registering for many events is not asked every time. `key` keeps jobs and events apart.
 */
export function signupOfferDue(key: string, id: string, max = 3): boolean {
  try {
    const offered: string[] = JSON.parse(window.sessionStorage.getItem(key) || '[]');
    if (offered.includes(id) || offered.length >= max) return false;
    window.sessionStorage.setItem(key, JSON.stringify([...offered, id]));
    return true;
  } catch {
    return false; // no storage (private mode): never stand between them and what they clicked
  }
}

const DEFAULT_LINES = [
  'Every AI tool and startup profile, with no limit',
  'Pricing, features and alternatives side by side',
  'Save tools and follow startups you care about',
];

/**
 * The popup card itself: a grey veil, the logo, "Sign up to view unlimited <things>", three short reasons and the
 * two ways in. It is drawn as soon as it is on the page, so the caller decides when: the profile wall above shows
 * it after the free views, and the funding rounds table shows it when a signed-out reader asks for every round.
 * `onClose` is what the cross does (leave the page for the wall, or just close for the table).
 */
export function SignupCard({ things, title, intro, lines = DEFAULT_LINES, onClose, closeLabel = 'Close', returnTo, skip }: {
  /** Fills "Sign up to view unlimited <things>". Leave it out when `title` is given. */
  things?: string;
  /** A whole title of its own, in place of "Sign up to view unlimited ...". */
  title?: string;
  /** The sentence under the title, in place of the usual one about the whole site. */
  intro?: string;
  lines?: string[]; onClose: () => void; closeLabel?: string;
  /** Where they land after signing up or in (a path on this site). Default: the page they are on. */
  returnTo?: string;
  /** A plain link under the two ways in, for going on without an account (e.g. straight to a job application). */
  skip?: { label: string; href?: string; newTab?: boolean; onClick?: () => void };
}) {
  // The form opens only when they choose one: the card comes first.
  const [form, setForm] = useState<null | 'signup' | 'signin'>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // While the card is up the page behind it doesn't scroll, and the keyboard starts in the card.
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!form) dialogRef.current?.focus();
    return () => { document.body.style.overflow = previous; };
  }, [form]);

  const textLink = 'font-semibold text-brand underline-offset-4 hover:underline focus:outline-none focus-visible:underline';
  const skipLink = 'inline-flex min-h-[44px] items-center text-gray-600 underline decoration-gray-300 underline-offset-4 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-gray-400 dark:decoration-gray-600 dark:hover:text-white sm:min-h-0';

  return (
    <>
      {/* A grey veil with a slight blur: the page still shows through behind the card, so people can see what
          they are signing up for, without being able to read it in full. */}
      <div className="fixed inset-0 z-overlay overflow-y-auto bg-gray-500/40 dark:bg-black/60 backdrop-blur-[3px] font-jakarta">
        <div className="flex min-h-full items-center justify-center p-3 sm:p-6">
          <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="browse-wall-title" aria-hidden={form ? true : undefined}
            className="relative w-full max-w-[460px] rounded-[16px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-2xl px-6 py-6 sm:px-9 sm:py-7 text-center focus:outline-none">
            <button type="button" onClick={onClose} aria-label={closeLabel} className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-gray-400">
              <X className="h-5 w-5" aria-hidden />
            </button>
            {/* The logo file has empty space around the mark, so it is drawn large and the space is trimmed with margins. */}
            <div className="-mt-3 -mb-4 flex justify-center"><Logo height={104} /></div>

            <h2 id="browse-wall-title" className="mt-3 font-sora text-[22px] sm:text-2xl font-bold leading-tight text-gray-900 dark:text-white">
              {title ?? `Sign up to view unlimited ${things ?? 'AI tools and startups'}`}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-gray-600 dark:text-gray-400">
              {intro ?? 'Udyaibase is India’s guide to AI: tools, startups, funding, jobs and events in one place. A free account opens all of it in under a minute.'}
            </p>

            <ul className="mx-auto mt-4 max-w-[340px] space-y-1.5 text-left text-sm text-gray-700 dark:text-gray-300">
              {lines.map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>

            <p className="mt-5 text-base text-gray-900 dark:text-white">
              <button type="button" onClick={() => setForm('signup')} className={textLink}>Sign up free</button>
            </p>
            <p className="mt-1.5 text-sm text-gray-600 dark:text-gray-400">
              Already have an account?{' '}
              <button type="button" onClick={() => setForm('signin')} className={textLink}>Sign in</button>
            </p>
            {skip && (
              <p className="mt-3 text-sm">
                {skip.href ? (
                  <a href={skip.href} onClick={skip.onClick} target={skip.newTab ? '_blank' : undefined} rel={skip.newTab ? 'noopener noreferrer' : undefined} className={skipLink}>
                    {skip.label}
                  </a>
                ) : (
                  // No address: the way on is something on this page (for example, opening the registration form).
                  <button type="button" onClick={skip.onClick} className={skipLink}>{skip.label}</button>
                )}
              </p>
            )}

            <p className="mt-4 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              By signing up you agree to our <Link href="/terms" className="underline hover:text-gray-700 dark:hover:text-gray-200">Terms</Link> and{' '}
              <Link href="/privacy" className="underline hover:text-gray-700 dark:hover:text-gray-200">Privacy Policy</Link>.
            </p>
          </div>
        </div>
      </div>

      {/* Closing the form returns to the card, never to the page behind it. */}
      {form && (
        <SignInModal key={form} isOpen onClose={() => setForm(null)} defaultMode={form} defaultTab="user"
          returnTo={returnTo ?? (typeof window !== 'undefined' ? window.location.pathname + window.location.search : null)} />
      )}
    </>
  );
}
