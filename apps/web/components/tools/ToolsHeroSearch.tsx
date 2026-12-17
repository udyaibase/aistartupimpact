'use client';

import { ToolMark } from '@/components/ui/DefaultMarks';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronDown, Loader2, Search, Star, X } from 'lucide-react';
import type { SearchableTool } from '@/lib/search/tool-search';
import { understandToolQuery } from '@/lib/search/understand';
import { PriceChip } from '@/components/tools/ToolMiniCard';

interface HeroTool extends SearchableTool {
  slug: string;
  logoUrl?: string | null;
  categorySlug?: string | null;
  parentCategorySlug?: string | null;
}

/** Shown as the rotating placeholder and as one-tap prompts: they teach that a plain sentence works. */
const PROMPTS = [
  'free tool to write blog posts',
  'logo maker',
  'meeting notes',
  'code assistant with API',
  'dub videos into Hindi',
  'customer support chatbot',
];

const SHOWN = 5;

/**
 * The search on the AI Tools home. Write what you need in your own words; as you type it shows what it understood
 * (price, free trial, the kind of tool) and the best matches, before you leave the page. Enter or "Search"
 * opens the full list with the same search.
 *
 * The matches come from the server (/api/tools/search), which searches the whole directory and sends back only the
 * few shown here, so the box works the same however many tools there are. The search text is not stored.
 */
export default function ToolsHeroSearch({ categories = [] }: { categories?: { slug: string; name: string }[] }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [value, setValue] = useState('');
  // '' = every category. Narrows the live results and the full-list link.
  const [category, setCategory] = useState('');
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const [promptIdx, setPromptIdx] = useState(0);
  /** The server's answer for a search: the best matches and how many there are in all. */
  const [found, setFound] = useState<{ key: string; tools: HeroTool[]; total: number; relaxed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  // Kept for the handlers below: the search itself starts when there is something to search for.
  const load = useCallback(() => {}, []);

  // Rotating placeholder while the box is idle.
  useEffect(() => {
    if (focused || value) return;
    const t = setInterval(() => setPromptIdx((i) => (i + 1) % PROMPTS.length), 3500);
    return () => clearInterval(t);
  }, [focused, value]);

  // Close when clicking outside.
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (!boxRef.current?.contains(e.target as Node)) setFocused(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const query = value.trim();
  const understood = useMemo(() => (query ? understandToolQuery(query) : null), [query]);
  // Ask the server for the best matches (lib/tools/server-search.ts): a short wait so typing sends one request,
  // not one per letter, and an answer for an older search is dropped.
  const searchKey = query.length >= 2 ? `q=${encodeURIComponent(query)}${category ? `&anycat=${encodeURIComponent(category)}` : ''}&pageSize=8` : '';
  useEffect(() => {
    if (!searchKey) { setLoading(false); return; }
    let stale = false;
    setLoading(true);
    const timer = setTimeout(() => {
      fetch(`/api/tools/search?${searchKey}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (stale || !Array.isArray(data?.tools)) return;
          setFound({ key: searchKey, tools: data.tools as HeroTool[], total: Number(data.total) || 0, relaxed: !!data.relaxed });
        })
        .catch(() => {})
        .finally(() => { if (!stale) setLoading(false); });
    }, 180);
    return () => { stale = true; clearTimeout(timer); };
  }, [searchKey]);
  // Only the answer to what is in the box now.
  const result = found && found.key === searchKey ? found : null;
  const matches = result?.tools.slice(0, SHOWN) || [];

  // The kind of tool the query seems to be about: the category most of the top matches share.
  const topCategory = useMemo(() => {
    const top = result?.tools.slice(0, 8) || [];
    if (top.length < 2) return null;
    const count = new Map<string, { name: string; slug: string; n: number }>();
    for (const t of top) {
      const name = t.parentCategory || t.category;
      const slug = t.parentCategorySlug || t.categorySlug;
      if (!name || !slug) continue;
      const c = count.get(slug) || { name, slug, n: 0 };
      c.n++;
      count.set(slug, c);
    }
    const best = [...count.values()].sort((a, b) => b.n - a.n)[0];
    return best && best.n >= Math.ceil(top.length / 2) ? best : null;
  }, [result]);

  const allHref = `/tools/all?q=${encodeURIComponent(query)}${category ? `&category=${encodeURIComponent(category)}` : ''}`;
  // A category and no words: that category's own page.
  const submitHref = query ? allHref : category ? `/tools/category/${category}` : null;
  const open = focused && query.length >= 2;

  useEffect(() => { setActive(-1); }, [query]);

  const go = (href: string) => { setFocused(false); router.push(href); };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && matches.length) { e.preventDefault(); setActive((i) => Math.min(i + 1, matches.length - 1)); }
    else if (e.key === 'ArrowUp' && matches.length) { e.preventDefault(); setActive((i) => Math.max(i - 1, -1)); }
    else if (e.key === 'Escape') { if (value) setValue(''); else inputRef.current?.blur(); setFocused(false); }
    else if (e.key === 'Enter' && active >= 0 && matches[active]) { e.preventDefault(); go(`/tools/${matches[active].slug}`); }
  };

  const pickPrompt = (p: string) => {
    setValue(p);
    load();
    setFocused(true);
    inputRef.current?.focus();
  };

  return (
    <div ref={boxRef} className="relative mx-auto mt-5 sm:mt-8 w-full max-w-3xl text-left">
      <form
        action="/tools/all"
        method="get"
        role="search"
        onSubmit={(e) => { e.preventDefault(); if (submitHref) go(submitHref); else inputRef.current?.focus(); }}
      >
        <div className={`flex items-center gap-2 rounded-xl border bg-white dark:bg-gray-900 pl-3.5 sm:pl-4 pr-2 h-12 sm:h-16 shadow-[0_1px_2px_rgba(16,24,40,0.05),0_8px_24px_-12px_rgba(16,24,40,0.12)] transition-colors ${focused ? 'border-gray-400 dark:border-gray-500' : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'}`}>
          {loading && query ? (
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-brand" aria-hidden />
          ) : (
            <Search className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-gray-400" aria-hidden />
          )}
          <label htmlFor="tools-home-search" className="sr-only">Search AI tools</label>
          <input
            ref={inputRef}
            id="tools-home-search"
            name="q"
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            value={value}
            onChange={(e) => { setValue(e.target.value); load(); setFocused(true); }}
            onFocus={() => { setFocused(true); load(); }}
            onKeyDown={onKeyDown}
            placeholder={`Search tools, e.g. ${PROMPTS[promptIdx]}`}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            className="min-w-0 flex-1 bg-transparent text-base text-navy dark:text-white placeholder:text-gray-400 placeholder:text-sm sm:placeholder:text-base font-jakarta focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {value && (
            <button type="button" onClick={() => { setValue(''); inputRef.current?.focus(); }} aria-label="Clear search" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600">
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
          {categories.length > 0 && (
            <div className="relative hidden sm:block shrink-0 border-l border-gray-200 dark:border-gray-700 pl-1">
              <label htmlFor="tools-home-category" className="sr-only">Category</label>
              <select
                id="tools-home-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="h-10 max-w-[11rem] cursor-pointer appearance-none truncate rounded-md bg-transparent pl-3 pr-8 text-sm font-medium text-gray-700 dark:text-gray-300 font-jakarta hover:bg-gray-50 dark:hover:bg-gray-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <option value="">All categories</option>
                {categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
            </div>
          )}
          <button type="submit" className="hidden sm:inline-flex h-11 shrink-0 items-center rounded-lg bg-brand px-5 text-sm font-semibold text-white font-jakarta transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">
            Search
          </button>
        </div>
      </form>


      {/* Popular searches: one tap fills the box and shows results */}
      <div className="-mx-4 mt-3 sm:mt-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-2 sm:overflow-visible sm:px-0">
        <span className="shrink-0 text-xs sm:text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">Popular:</span>
        {PROMPTS.slice(0, 4).map((p) => (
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

      {open && (
        <div id={listId} role="listbox" className="absolute left-0 right-0 top-[3.25rem] sm:top-[4.25rem] z-30 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-xl">
          {(
            <>
              {/* What it understood */}
              {(understood?.chips.length || topCategory) ? (
                <div className="flex flex-wrap items-center gap-1.5 border-b border-gray-100 dark:border-gray-800 px-4 py-2.5">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-gray-500 dark:text-gray-400 font-jakarta">
                    Matching
                  </span>
                  {topCategory && (
                    <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta">{topCategory.name}</span>
                  )}
                  {understood?.chips.map((c) => (
                    <span key={`${c.kind}-${c.label}`} className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta">{c.label}</span>
                  ))}
                </div>
              ) : null}

              {!result ? (
                <p className="flex items-center gap-2 px-4 py-4 text-sm text-gray-500 font-jakarta"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Searching…</p>
              ) : matches.length === 0 ? (
                <p className="px-4 py-4 text-sm text-gray-500 dark:text-gray-400 font-jakarta">
                  No tool matches that yet. Try fewer words, or describe the job (“transcribe”, “logo”, “invoices”).
                </p>
              ) : (
                <ul className="py-1.5">
                  {result?.relaxed && (
                    <li className="px-4 pb-1 pt-1 text-xs text-gray-500 font-jakarta">Nothing matched every filter, so these are the closest tools.</li>
                  )}
                  {matches.map((t, i) => (
                    <li key={t.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                      <button
                        type="button"
                        onMouseEnter={() => setActive(i)}
                        onClick={() => go(`/tools/${t.slug}`)}
                        className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${i === active ? 'bg-gray-50 dark:bg-gray-900' : ''}`}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900">
                          {t.logoUrl ? <Image src={t.logoUrl} alt="" width={36} height={36} sizes="36px" className="h-full w-full object-cover" /> : <span className="font-sora text-sm font-bold text-gray-500"><ToolMark /></span>}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="font-sora text-sm font-bold text-navy dark:text-white line-clamp-1">{t.name}</span>
                            <span className="hidden sm:inline text-xs text-gray-400 font-jakarta line-clamp-1">{t.parentCategory || t.category}</span>
                          </span>
                          <span className="block text-xs text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">{t.tagline}</span>
                        </span>
                        {Number(t.rating) > 0 && (
                          <span className="hidden sm:flex shrink-0 items-center gap-1 text-xs font-bold text-gray-600 dark:text-gray-300">
                            <Star className="h-3.5 w-3.5 fill-yellow-500 text-yellow-500" aria-hidden /> {Number(t.rating).toFixed(1)}
                          </span>
                        )}
                        <PriceChip pricing={t.pricing} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <button
                type="button"
                onClick={() => go(allHref)}
                className="flex w-full items-center justify-between gap-3 border-t border-gray-100 dark:border-gray-800 px-4 py-3 text-left text-sm font-semibold text-brand font-jakarta hover:bg-gray-100 dark:hover:bg-gray-900"
              >
                <span>
                  {result && result.total > SHOWN ? `See all ${result.total} results` : 'See results in the full list'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
