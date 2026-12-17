'use client';

import { useMemo, useRef, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, X, Loader2 } from 'lucide-react';
import StoryCard, { type StoryCardData } from '@/components/stories/StoryCard';
import FeaturedStories from '@/components/stories/FeaturedStories';
import { usePagedArticles } from '@/components/shared/usePagedArticles';
import type { ArticleFacetRow } from '@/lib/articles/list';

type Source = 'all' | 'founders' | 'editorial';
const SOURCES: { id: Source; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'founders', label: 'By founders' },
  { id: 'editorial', label: 'Editorial' },
];

interface Story extends StoryCardData { isFeatured?: boolean | null }

/**
 * The stories list. Filters live in the address (?from=founders&topic=…&q=…) so a filtered view can be shared
 * and the back button returns to it. Stories load 12 at a time from the server (filters included), so a visit
 * downloads only what's on screen; the chip counts come from `facets`.
 */
export default function StoriesListClient({ initial, leads: leadStories, facets }: {
  /** The first page of the unfiltered list (featured stories left out). */
  initial: { items: Story[]; total: number };
  /** The featured stories shown on top of the unfiltered list. */
  leads: Story[];
  facets: ArticleFacetRow[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const source = (SOURCES.some((s) => s.id === params.get('from')) ? params.get('from') : 'all') as Source;
  const topic = params.get('topic') || 'all';
  const urlQuery = params.get('q') || '';

  // The search box updates the address after a short pause, not on every key.
  const [query, setQuery] = useState(urlQuery);
  useEffect(() => setQuery(urlQuery), [urlQuery]);

  const setParams = useCallback((next: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) {
      if (!v || v === 'all') sp.delete(k); else sp.set(k, v);
    }
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  useEffect(() => {
    if (query === urlQuery) return;
    const t = setTimeout(() => setParams({ q: query.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [query, urlQuery, setParams]);

  const counts = useMemo(() => {
    const c = { all: 0, founders: 0, editorial: 0 };
    facets.forEach((f) => { c.all += f.n; if (f.founder) c.founders += f.n; else c.editorial += f.n; });
    return c;
  }, [facets]);

  // Topic chips for the chosen author kind, biggest first.
  const topics = useMemo(() => {
    const m = new Map<string, number>();
    facets
      .filter((f) => source === 'all' || (source === 'founders') === f.founder)
      .forEach((f) => m.set(f.topic, (m.get(f.topic) || 0) + f.n));
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  }, [facets, source]);

  const filtering = source !== 'all' || topic !== 'all' || urlQuery !== '';
  const listQuery = useMemo(() => {
    if (!filtering) return '';
    const p = new URLSearchParams();
    if (source !== 'all') p.set('from', source);
    if (topic !== 'all') p.set('topic', topic);
    if (urlQuery) p.set('q', urlQuery);
    return p.toString();
  }, [filtering, source, topic, urlQuery]);
  // The unfiltered list leaves out the featured stories, which sit on top.
  const leads = filtering ? [] : leadStories;
  const baseQuery = leadStories.length ? `exclude=${encodeURIComponent(leadStories.map((l) => l.slug).join(','))}` : '';
  const list = usePagedArticles<Story>('stories', initial, listQuery, baseQuery);
  const shown = list.items;
  const restCount = list.total;

  const clearAll = () => { setQuery(''); router.replace(pathname, { scroll: false }); };

  return (
    <div>
      {/* Who wrote it */}
      <div role="tablist" aria-label="Show stories" className="flex gap-1 rounded-[12px] bg-gray-100 dark:bg-gray-900 p-1">
        {SOURCES.map((s) => {
          const on = source === s.id;
          return (
            <button key={s.id} type="button" role="tab" aria-selected={on}
              onClick={() => setParams({ from: s.id, topic: null })}
              className={`flex-1 min-h-[40px] whitespace-nowrap rounded-[9px] px-2 text-sm font-semibold font-jakarta transition-colors ${on
                ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm'
                : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'}`}>
              {s.label} <span className={`tabular-nums ${on ? 'text-gray-400' : 'text-gray-400/80'}`}>{counts[s.id]}</span>
            </button>
          );
        })}
      </div>

      {/* Search */}
      <div className="relative mt-3">
        <label htmlFor="stories-search" className="sr-only">Search stories</label>
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        <input id="stories-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)}
          inputMode="search" enterKeyHint="search" placeholder="Search by title, founder or topic"
          className="w-full min-h-[44px] rounded-[12px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 pl-10 pr-11 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 font-jakarta focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand [&::-webkit-search-cancel-button]:hidden" />
        {query && (
          <button type="button" onClick={() => { setQuery(''); setParams({ q: null }); }} aria-label="Clear search"
            className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800">
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {/* Topics */}
      {topics.length > 1 && (
        <div className="-mx-4 mt-3 overflow-x-auto px-4 scrollbar-hide sm:mx-0 sm:px-0">
          <div className="flex w-max gap-2 pb-1" role="group" aria-label="Topics">
            {[{ name: 'all', count: topics.reduce((n, t) => n + t.count, 0) }, ...topics].map((t) => {
              const on = topic === t.name;
              return (
                <button key={t.name} type="button" aria-pressed={on} onClick={() => setParams({ topic: t.name })}
                  className={`min-h-[40px] shrink-0 rounded-full border px-4 text-sm font-semibold font-jakarta transition-colors ${on
                    ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                    : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700'}`}>
                  {t.name === 'all' ? 'All topics' : t.name} <span className="tabular-nums opacity-60">{t.count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Featured stories: up to three in one place, moving by themselves */}
      <FeaturedStories stories={leads} />

      {/* The rest */}
      <div className="mt-8 mb-1 sm:mb-4 flex items-center justify-between gap-3">
        <h2 className="font-sora text-lg font-bold text-gray-900 dark:text-white">
          {filtering ? 'Results' : 'More stories'}
        </h2>
        <div className="flex items-center gap-3">
          <span className="text-sm text-gray-500 font-jakarta" aria-live="polite">
            {list.loading ? 'Searching…' : `${restCount} ${restCount === 1 ? 'story' : 'stories'}`}
          </span>
          {filtering && (
            <button type="button" onClick={clearAll} className="min-h-[40px] px-2 text-sm font-semibold text-brand hover:underline font-jakarta">
              Clear filters
            </button>
          )}
        </div>
      </div>

      {list.loading && shown.length === 0 ? (
        <div className="flex justify-center py-14"><Loader2 className="h-5 w-5 animate-spin text-brand" aria-label="Loading stories" /></div>
      ) : list.failed && shown.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-gray-300 dark:border-gray-700 px-4 py-14 text-center">
          <p className="text-[15px] text-gray-600 dark:text-gray-300 font-jakarta">Couldn&apos;t load stories.</p>
          <button type="button" onClick={list.retry} className="mt-3 min-h-[44px] rounded-[10px] px-4 text-sm font-semibold text-brand hover:bg-brand/5">
            Try again
          </button>
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-gray-300 dark:border-gray-700 px-4 py-14 text-center">
          <p className="text-[15px] text-gray-600 dark:text-gray-300 font-jakarta">No stories match these filters.</p>
          <button type="button" onClick={clearAll} className="mt-3 min-h-[44px] rounded-[10px] px-4 text-sm font-semibold text-brand hover:bg-brand/5">
            Show all stories
          </button>
        </div>
      ) : (
        <div className={`grid grid-cols-1 sm:grid-cols-2 sm:gap-4 transition-opacity ${list.loading ? 'opacity-50' : ''}`} aria-busy={list.loading}>
          {shown.map((s) => <StoryCard key={s.slug} story={s} sizes="(max-width: 640px) 96px, 400px" />)}
        </div>
      )}

      {list.hasMore && !list.loading && (list.failed ? (
        <div className="py-6 text-center">
          <button type="button" onClick={list.retry} className="min-h-[44px] rounded-[10px] px-4 text-sm font-semibold text-brand hover:bg-brand/5">
            Couldn&apos;t load more. Try again
          </button>
        </div>
      ) : list.loadingMore ? (
        <div className="flex items-center justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-brand" aria-label="Loading more stories" /></div>
      ) : (
        // Remounted after each page, so it fires again if it's still on screen.
        <StoriesInfiniteScrollTrigger onIntersect={list.loadMore} />
      ))}
    </div>
  );
}

function StoriesInfiniteScrollTrigger({ onIntersect }: { onIntersect: () => void }) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onIntersectRef = useRef(onIntersect);
  onIntersectRef.current = onIntersect;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) onIntersectRef.current();
    }, { rootMargin: '200px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={sentinelRef} className="flex items-center justify-center py-6">
      <Loader2 className="h-5 w-5 animate-spin text-brand" aria-label="Loading more stories" />
    </div>
  );
}
