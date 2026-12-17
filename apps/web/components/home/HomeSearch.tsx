'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUp, Briefcase, Building2, CalendarDays, Plus, Search, Wrench } from 'lucide-react';
import type { QuickHit, QuickResults } from '@/app/api/home/search/route';

export type SearchScope = 'all' | 'jobs' | 'startups' | 'tools' | 'events';
type Group = Exclude<SearchScope, 'all'>;

const SCOPES: { id: SearchScope; name: string; placeholder: string }[] = [
  { id: 'all', name: 'All', placeholder: 'Ask in your own words' },
  { id: 'jobs', name: 'Jobs', placeholder: 'ML engineer jobs in Pune' },
  { id: 'startups', name: 'Startups', placeholder: 'Funded fintech startups in Bengaluru' },
  { id: 'tools', name: 'Tools', placeholder: 'Free tool to write blog posts' },
  { id: 'events', name: 'Events', placeholder: 'Hackathons in Hyderabad' },
];

const GROUPS: { id: Group; name: string; icon: ReactNode }[] = [
  { id: 'jobs', name: 'Jobs', icon: <Briefcase /> },
  { id: 'startups', name: 'Startups', icon: <Building2 /> },
  { id: 'tools', name: 'AI tools', icon: <Wrench /> },
  { id: 'events', name: 'Events', icon: <CalendarDays /> },
];

/** Where pressing Enter goes: the full list for that kind of thing, already searched. */
function resultsHref(scope: SearchScope, q: string) {
  const text = encodeURIComponent(q.trim());
  if (!text) return scope === 'jobs' ? '/jobs' : scope === 'startups' ? '/startups/all' : scope === 'tools' ? '/tools' : scope === 'events' ? '/events' : '/search';
  if (scope === 'jobs') return `/jobs?q=${text}`;
  if (scope === 'startups') return `/startups/all?q=${text}`;
  if (scope === 'events') return `/events?q=${text}`;
  // The AI tools list reads a sentence the same way the quick results do; the general search page matches names only.
  return scope === 'tools' ? `/tools/all?q=${text}` : `/search?q=${text}`;
}

/**
 * With "All" chosen, a typed sentence goes to the list its quick results came from (the one with the most matches),
 * because that list understands the sentence. A name, or a sentence with no matches yet, goes to the general search.
 */
function bestScope(scope: SearchScope, q: string, hits: QuickResults | null): SearchScope {
  if (scope !== 'all' || !hits || q.trim().split(/\s+/).length < 2) return scope;
  const order: Group[] = ['tools', 'startups', 'jobs', 'events'];
  const best = order.reduce((a, b) => (hits[b].length > hits[a].length ? b : a));
  return hits[best].length > 0 ? best : scope;
}

/**
 * The homepage search box. One box for everything on the site: type, and matching jobs, startups, AI tools and
 * events appear underneath; Enter opens the full results. The chips inside the box narrow it to one kind of thing.
 */
export default function HomeSearch({ onScope }: { onScope?: (scope: SearchScope) => void }) {
  const id = useId();
  const router = useRouter();
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [open, setOpen] = useState(false);
  const [hits, setHits] = useState<QuickResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);

  const text = q.trim();
  const ready = text.length >= 2;

  // Quick results while typing. Waits for a pause, and drops an answer that a newer keystroke has overtaken.
  useEffect(() => {
    if (!ready) { setHits(null); setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/home/search?q=${encodeURIComponent(text)}`, { signal: controller.signal });
        if (!res.ok) throw new Error(String(res.status));
        setHits(await res.json());
      } catch (err) {
        if ((err as Error).name === 'AbortError') return;
        setHits({ jobs: [], startups: [], tools: [], events: [] });
      }
      setLoading(false);
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [text, ready]);

  // Close when the visitor clicks elsewhere; "/" jumps to the box from anywhere on the page.
  useEffect(() => {
    const onDown = (e: PointerEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  // Each match carries its place in the list, so the arrow keys and the highlighted row agree.
  const groups = useMemo(() => {
    let n = 0;
    return GROUPS.filter((g) => scope === 'all' || scope === g.id)
      .map((g) => ({ ...g, items: (hits?.[g.id] ?? []).map((hit) => ({ hit, index: n++ })) }))
      .filter((g) => g.items.length > 0);
  }, [hits, scope]);
  const allHref = resultsHref(bestScope(scope, text, hits), text);
  // Every row the arrow keys can land on, in the order shown: the matches, then "see all results".
  // Nothing by that name yet: offer to add it. Shown once the answer is in, never while results are still loading.
  const adds = useMemo(() => {
    if (!hits || loading) return [];
    const out: { label: string; href: string }[] = [];
    const none = hits.startups.length === 0 && hits.tools.length === 0;
    if (scope === 'startups' ? hits.startups.length === 0 : scope === 'all' && none) out.push({ label: 'List your startup free', href: '/submit-startup' });
    if (scope === 'tools' ? hits.tools.length === 0 : scope === 'all' && none) out.push({ label: 'Submit your AI tool free', href: '/submit-tool' });
    return out;
  }, [hits, loading, scope]);
  const matchCount = groups.reduce((sum, g) => sum + g.items.length, 0);
  const rows: { href: string }[] = useMemo(
    () => [...groups.flatMap((g) => g.items.map((i) => ({ href: i.hit.href }))), ...adds.map((a) => ({ href: a.href })), { href: allHref }],
    [groups, adds, allHref],
  );
  const showPanel = open && ready;

  const pickScope = (next: SearchScope) => { setScope(next); setActive(-1); onScope?.(next); inputRef.current?.focus(); };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!text && scope === 'all') { inputRef.current?.focus(); return; }
    router.push(active >= 0 && showPanel ? rows[active].href : allHref);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setOpen(false); setActive(-1); return; }
    if (!showPanel || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    setActive((i) => (e.key === 'ArrowDown' ? (i + 1) % rows.length : (i <= 0 ? rows.length : i) - 1));
  };

  const placeholder = SCOPES.find((s) => s.id === scope)!.placeholder;

  const row = (hit: QuickHit, icon: ReactNode, n: number) => {
    const on = n === active;
    return (
      <li key={hit.href} role="presentation">
        <Link id={`${id}-o-${n}`} role="option" aria-selected={on} href={hit.href} tabIndex={-1}
          className={`flex items-center gap-3 rounded-lg px-2.5 py-2 transition-colors ${on ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}>
          {hit.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hit.logoUrl} alt="" width={32} height={32} loading="lazy" className="h-8 w-8 shrink-0 rounded-md border border-gray-100 bg-white object-contain dark:border-gray-700" />
          ) : (
            <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-jakarta text-sm font-semibold text-gray-900 dark:text-white">{hit.title}</span>
            {hit.sub && <span className="block truncate font-jakarta text-xs text-gray-500 dark:text-gray-400">{hit.sub}</span>}
          </span>
        </Link>
      </li>
    );
  };

  return (
    <div className="mx-auto mt-5 max-w-2xl sm:mt-8">
      <div ref={boxRef} className="relative scroll-mt-32">
        <form role="search" action={resultsHref(scope, '')} method="get" onSubmit={onSubmit}
          className="home-search rounded-2xl bg-white text-left dark:bg-gray-900">
          <div className="flex items-center gap-2.5 px-3.5 pt-2 sm:px-4 sm:pt-3.5">
            <Search aria-hidden className="h-5 w-5 shrink-0 text-gray-400" />
            <label htmlFor={`${id}-q`} className="sr-only">Search Udyaibase</label>
            <input ref={inputRef} id={`${id}-q`} name="q" type="text" inputMode="search" enterKeyHint="search" value={q} placeholder={placeholder}
              autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={120}
              role="combobox" aria-expanded={showPanel} aria-controls={`${id}-list`} aria-autocomplete="list"
              aria-activedescendant={showPanel && active >= 0 ? `${id}-o-${active}` : undefined}
              onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(-1); }}
              onFocus={() => {
                setOpen(true);
                if (window.matchMedia('(max-width: 639px)').matches) {
                  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                  window.setTimeout(() => boxRef.current?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' }), 250);
                }
              }} onKeyDown={onKeyDown}
              className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 font-jakarta text-base text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-0 dark:text-white sm:text-lg" />
          </div>
          <div className="flex items-center gap-1.5 pb-2 pl-2 pr-2 pt-1 sm:gap-2 sm:py-2 sm:pl-2.5">
            <div role="group" aria-label="Search in" className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto scrollbar-hide sm:gap-1">
              {SCOPES.map((s) => (
                <button key={s.id} type="button" aria-pressed={s.id === scope} onClick={() => pickScope(s.id)}
                  className={`relative h-8 shrink-0 rounded-full px-2.5 font-jakarta text-[13px] font-medium sm:px-3 transition-colors after:absolute after:-inset-y-1.5 after:inset-x-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                    s.id === scope ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'}`}>
                  {s.name}
                </button>
              ))}
            </div>
            <button type="submit" aria-label="Search"
              className={`grid h-10 w-10 shrink-0 place-items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 motion-safe:active:scale-95 ${
                text ? 'bg-brand text-white hover:opacity-90' : 'bg-gray-200 text-gray-500 dark:bg-gray-700 dark:text-gray-400'}`}>
              <ArrowUp aria-hidden className="h-5 w-5" />
            </button>
          </div>
        </form>

        <div id={`${id}-list`} role="listbox" aria-label="Quick results" hidden={!showPanel}
          className="home-fade absolute inset-x-0 top-full z-30 mt-2 max-h-[min(60vh,22rem)] overflow-y-auto overscroll-contain rounded-2xl sm:max-h-[60vh] border border-gray-200 bg-white p-2 text-left shadow-xl shadow-gray-900/5 dark:border-gray-700 dark:bg-gray-900">
          {showPanel && (
            <>
              {/* What a typed sentence was read as, so the visitor sees why these results came up. */}
              {!loading && groups.length > 0 && (hits?.understood?.length ?? 0) > 0 && (
                <p className="flex flex-wrap items-center gap-1.5 px-2.5 pb-1 pt-2 font-jakarta text-xs text-gray-500 dark:text-gray-400">
                  <span>Understood as</span>
                  {hits!.understood!.map((label) => (
                    <span key={label} className="rounded-md bg-gray-100 px-2 py-0.5 font-semibold text-gray-700 dark:bg-gray-800 dark:text-gray-300">{label}</span>
                  ))}
                </p>
              )}
              {groups.map((g) => (
                <div key={g.id} role="group" aria-label={g.name}>
                  <p aria-hidden className="px-2.5 pb-1 pt-2 font-jakarta text-[11px] font-semibold uppercase tracking-wider text-gray-400">{g.name}</p>
                  <ul role="presentation">{g.items.map((i) => row(i.hit, g.icon, i.index))}</ul>
                </div>
              ))}
              {groups.length === 0 && (
                <p className="px-2.5 py-3 font-jakarta text-sm text-gray-500 dark:text-gray-400">
                  {loading ? 'Searching…' : `No quick matches for “${text}”.`}
                </p>
              )}
              {adds.length > 0 && (
                <div role="group" aria-label="Not listed yet" className={groups.length > 0 ? 'mt-1 border-t border-gray-100 pt-1 dark:border-gray-800' : ''}>
                  <p aria-hidden className="px-2.5 pb-1 pt-2 font-jakarta text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                    {scope === 'tools' ? 'Tool not listed yet?' : scope === 'startups' ? 'Startup not listed yet?' : 'Not listed yet?'}
                  </p>
                  {adds.map((a, k) => {
                    const on = active === matchCount + k;
                    return (
                      <Link key={a.href} id={`${id}-o-${matchCount + k}`} role="option" aria-selected={on} href={a.href} tabIndex={-1}
                        className={`flex items-center gap-3 rounded-lg px-2.5 py-2 font-jakarta text-sm font-semibold text-gray-900 transition-colors dark:text-white ${on ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}>
                        <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-gray-900 text-white dark:bg-white dark:text-gray-900"><Plus className="h-4 w-4" /></span>
                        <span className="min-w-0 flex-1 truncate">{a.label}</span>
                        <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-gray-400" />
                      </Link>
                    );
                  })}
                </div>
              )}
              <div className={groups.length > 0 || adds.length > 0 ? 'mt-1 border-t border-gray-100 pt-1 dark:border-gray-800' : ''}>
                <Link id={`${id}-o-${rows.length - 1}`} role="option" aria-selected={active === rows.length - 1} href={allHref} tabIndex={-1}
                  className={`flex items-center gap-3 rounded-lg px-2.5 py-2.5 font-jakarta text-sm font-semibold text-gray-900 transition-colors dark:text-white ${
                    active === rows.length - 1 ? 'bg-gray-100 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}>
                  <span aria-hidden className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand/10 text-brand"><Search className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1 truncate">See all results for “{text}”</span>
                  <ArrowRight aria-hidden className="h-4 w-4 shrink-0 text-gray-400" />
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
