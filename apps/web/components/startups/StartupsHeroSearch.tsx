'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowRight, BadgeCheck, ChevronDown, Loader2, Search, X } from 'lucide-react';
import { roundLabel, usdLabel } from '@/lib/funding/format';

type Match = {
  id: string; name: string; slug: string; tagline?: string | null; logoUrl?: string | null; stage: string;
  headquartersCity?: string | null; category?: string | null; isVerified?: boolean; totalUsd?: number;
};
type Chip = { kind: string; label: string };

/** One-tap examples: they teach that a plain sentence works. */
export const STARTUP_PROMPTS = [
  'Funded fintech in Bengaluru',
  'AI for hospitals',
  'Seed stage edtech',
  'Startups helping farmers',
  'Voice AI in India',
];

const SHOWN = 5;
const DEBOUNCE_MS = 220;

/**
 * The search on the AI Startups home. Write what you are looking for in your own words; as you type it shows what it
 * understood (city, stage, sector, funded) and the best matches, from the same search the full list uses
 * (/api/startups/search). Enter or "Search" opens the full list with the same search.
 */
/** `plain` is the startups hub hero: left-aligned, a flat bordered box, and popular searches as underlined links. */
export default function StartupsHeroSearch({ sectors = [], tone = 'light' }: { sectors?: string[]; tone?: 'light' | 'plain' }) {
  const plain = tone === 'plain';
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [value, setValue] = useState('');
  const [sector, setSector] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [promptIdx, setPromptIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ key: string; matches: Match[]; total: number; chips: Chip[]; relaxed: boolean } | null>(null);

  const query = value.trim();
  const key = `${query}|${sector}`;

  // Rotating placeholder while the box is idle.
  useEffect(() => {
    if (focused || value) return;
    const t = setInterval(() => setPromptIdx((i) => (i + 1) % STARTUP_PROMPTS.length), 3500);
    return () => clearInterval(t);
  }, [focused, value]);

  // Close when clicking outside.
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setFocused(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Ask the server after a short pause in typing; only the newest answer is kept.
  useEffect(() => {
    if (query.length < 2) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    const t = setTimeout(() => {
      const params = new URLSearchParams({ q: query, limit: String(SHOWN), page: '1' });
      if (sector) params.set('category', sector);
      fetch(`/api/startups/search?${params}`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          setResult({
            key,
            matches: (d.startups || []).slice(0, SHOWN),
            total: Number(d.total ?? (d.startups || []).length),
            chips: d.understood?.chips || [],
            relaxed: !!d.understood?.relaxed,
          });
        })
        .catch(() => {})
        .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, DEBOUNCE_MS);
    return () => { clearTimeout(t); controller.abort(); };
  }, [query, sector, key]);

  const fresh = result && result.key === key ? result : null;
  const matches = fresh?.matches || [];
  const allHref = `/startups/all?q=${encodeURIComponent(query)}${sector ? `&category=${encodeURIComponent(sector)}` : ''}`;
  // A sector and no words: the full list filtered to that sector.
  const submitHref = query ? allHref : sector ? `/startups/all?category=${encodeURIComponent(sector)}` : null;
  const open = focused && query.length >= 2;

  useEffect(() => { setActive(-1); }, [query]);

  const go = (href: string) => { setFocused(false); router.push(href); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); setActive((i) => Math.min(i + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
    else if (e.key === 'Escape') { if (value) setValue(''); else inputRef.current?.blur(); setFocused(false); }
    else if (e.key === 'Enter' && active >= 0 && matches[active]) { e.preventDefault(); go(`/startups/${matches[active].slug}`); }
  };

  const pickPrompt = (p: string) => {
    setValue(p);
    setFocused(true);
    inputRef.current?.focus();
  };

  return (
    <div ref={boxRef} className={`relative w-full text-left ${plain ? 'mt-6 sm:mt-9' : 'mx-auto mt-5 sm:mt-8 max-w-3xl'}`}>
      <form
        action="/startups/all"
        method="get"
        role="search"
        onSubmit={(e) => { e.preventDefault(); if (submitHref) go(submitHref); else inputRef.current?.focus(); }}
      >
        <div className={`flex items-center border transition-colors ${plain
          ? `h-12 sm:h-[58px] gap-3 rounded-[8px] bg-white dark:bg-[#141416] pl-4 pr-1.5 ${focused ? 'border-gray-500 dark:border-gray-500' : 'border-gray-300 dark:border-gray-800 hover:border-gray-400 dark:hover:border-gray-700'}`
          : `h-12 sm:h-16 gap-2 rounded-xl bg-white dark:bg-gray-900 pl-3.5 sm:pl-4 pr-2 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_8px_24px_-12px_rgba(16,24,40,0.12)] ${focused ? 'border-gray-400 dark:border-gray-500' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'}`}`}>
          {loading && query ? (
            <Loader2 className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 animate-spin text-brand" aria-hidden />
          ) : (
            <Search className={`shrink-0 text-gray-400 ${plain ? 'h-[18px] w-[18px]' : 'h-4 w-4 sm:h-5 sm:w-5'}`} aria-hidden />
          )}
          <label htmlFor="startups-home-search" className="sr-only">Search AI startups</label>
          <input
            ref={inputRef}
            id="startups-home-search"
            name="q"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={value}
            onChange={(e) => { setValue(e.target.value); setFocused(true); }}
            onFocus={() => setFocused(true)}
            onKeyDown={onKeyDown}
            placeholder={plain ? 'Company, founder or product' : `Search startups, e.g. ${STARTUP_PROMPTS[promptIdx].toLowerCase()}`}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            className="min-w-0 flex-1 self-stretch bg-transparent text-base text-navy dark:text-white placeholder:text-gray-400 placeholder:text-sm sm:placeholder:text-base font-jakarta focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {value && (
            <button type="button" onClick={() => { setValue(''); inputRef.current?.focus(); }} aria-label="Clear search" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
          {sectors.length > 0 && (
            <div className={`relative hidden sm:flex shrink-0 items-center self-stretch border-l ${plain ? 'w-44 border-gray-300 dark:border-gray-800' : 'border-gray-200 dark:border-gray-700 pl-1'}`}>
              <label htmlFor="startups-home-sector" className="sr-only">Sector</label>
              <select
                id="startups-home-sector"
                value={sector}
                onChange={(e) => setSector(e.target.value)}
                className={`cursor-pointer appearance-none truncate bg-transparent text-gray-700 dark:text-gray-300 font-jakarta focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${plain ? 'h-full w-full pl-5 pr-9 text-[15px]' : 'h-10 max-w-[11rem] rounded-md pl-3 pr-8 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-800'}`}
              >
                <option value="">All sectors</option>
                {sectors.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <ChevronDown className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 ${plain ? 'right-3 text-gray-600 dark:text-gray-300' : 'right-2 text-gray-400'}`} aria-hidden />
            </div>
          )}
          <button type="submit" className={`hidden sm:inline-flex h-11 shrink-0 items-center bg-brand text-white font-jakarta font-semibold transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 ${plain ? 'rounded-[6px] px-5 text-[15px]' : 'rounded-lg px-5 text-sm'}`}>
            Search
          </button>
        </div>
      </form>

      {/* Popular searches: one tap fills the box and shows results */}
      {plain ? (
        <p className="mt-4 sm:mt-5 flex flex-wrap items-baseline gap-x-4 gap-y-1.5 text-[13px] sm:text-sm font-jakarta">
          <span className="text-gray-500 dark:text-gray-400">Popular:</span>
          {STARTUP_PROMPTS.slice(0, 3).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => pickPrompt(p)}
              className="text-navy dark:text-gray-200 underline decoration-gray-400 dark:decoration-gray-500 underline-offset-4 transition-colors hover:text-brand hover:decoration-brand"
            >
              {p}
            </button>
          ))}
        </p>
      ) : (
      <div className="-mx-4 mt-3 sm:mt-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-2 sm:overflow-visible sm:px-0">
        <span className="shrink-0 text-xs sm:text-[13px] font-jakarta text-gray-500 dark:text-gray-400">Popular:</span>
        {STARTUP_PROMPTS.slice(0, 4).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => pickPrompt(p)}
            className="shrink-0 whitespace-nowrap rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-2.5 py-0.5 sm:px-3 sm:py-1 text-xs sm:text-[13px] text-gray-700 dark:text-gray-300 font-jakarta transition-colors hover:border-gray-400 dark:hover:border-gray-500"
          >
            {p}
          </button>
        ))}
      </div>
      )}

      {open && (
        <div id={listId} role="listbox" className="absolute left-0 right-0 top-[3.25rem] sm:top-[4.25rem] z-30 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
          {fresh && fresh.chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 dark:border-gray-800 px-4 py-2.5">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 font-jakarta">Matching</span>
              {fresh.chips.map((c) => (
                <span key={`${c.kind}-${c.label}`} className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta">{c.label}</span>
              ))}
            </div>
          )}

          {!fresh ? (
            <p className="flex items-center gap-2 px-4 py-4 text-sm text-gray-500 font-jakarta"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Searching…</p>
          ) : matches.length === 0 ? (
            <p className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400 font-jakarta">
              No startup matches that yet. Try fewer words, a sector (“fintech”) or a city (“Pune”).
            </p>
          ) : (
            <ul className="py-1.5">
              {fresh.relaxed && (
                <li className="px-4 pb-1 pt-1 text-xs text-gray-500 font-jakarta">Nothing matched every filter, so these are the closest startups.</li>
              )}
              {matches.map((s, i) => {
                const raised = usdLabel(Number(s.totalUsd || 0) * 100);
                return (
                  <li key={s.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                    <button
                      type="button"
                      onMouseEnter={() => setActive(i)}
                      onClick={() => go(`/startups/${s.slug}`)}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${i === active ? 'bg-gray-50 dark:bg-gray-800/60' : ''}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
                        {s.logoUrl ? <Image src={s.logoUrl} alt="" width={36} height={36} sizes="36px" className="h-full w-full object-cover" /> : <span className="font-sora text-sm font-bold text-gray-500">{s.name.trim().charAt(0).toUpperCase()}</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="font-sora text-sm font-bold text-navy dark:text-white line-clamp-1">{s.name.trim()}</span>
                          {s.isVerified && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-brand" aria-label="Verified" />}
                        </span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">
                          {[s.headquartersCity?.split(',')[0].trim(), s.category, roundLabel(s.stage)].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {raised && <span className="hidden sm:block shrink-0 text-xs font-semibold text-emerald-600 dark:text-emerald-400 font-jakarta">Raised {raised}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <button
            type="button"
            onClick={() => go(allHref)}
            className="flex w-full items-center justify-between gap-3 border-t border-gray-100 dark:border-gray-800 px-4 py-3 text-left text-sm font-semibold text-brand font-jakarta hover:bg-gray-50 dark:hover:bg-gray-800/60"
          >
            <span>{fresh && fresh.total > SHOWN ? `See all ${fresh.total} results` : 'See results in the full list'}</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
