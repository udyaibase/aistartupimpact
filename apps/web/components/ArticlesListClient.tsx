'use client';

import { PersonMark } from '@/components/ui/DefaultMarks';
import SponsoredTag from '@/components/article/SponsoredTag';
import { useState, useMemo, useEffect } from 'react';
import IntentLink from '@/components/IntentLink';
import { Clock, ArrowRight, Search, X, ChevronDown, Loader2 } from 'lucide-react';
import { usePagedArticles } from '@/components/shared/usePagedArticles';
import type { ArticleFacetRow } from '@/lib/articles/list';

interface Article {
  slug: string;
  title: string;
  excerpt?: string;
  thumbnailImage?: string;
  coverImage?: string;
  author?: { name?: string };
  category?: { name?: string };
  type?: string;
  isSponsored?: boolean;
  publishedAt?: string;
  readTimeMinutes?: number;
}

type TimeRange = 'all' | 'today' | 'week' | 'month';

function formatDate(d: string) {
  return d
    ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    : '';
}

/**
 * The /news list. Articles load 12 at a time from the server, with the category, time and search filters applied
 * there, so a visit downloads only what's on screen. Chip counts come from `facets`.
 */
export default function ArticlesListClient({ initial, facets }: {
  /** The first page of the unfiltered list. */
  initial: { items: Article[]; total: number };
  facets: ArticleFacetRow[];
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [timeRange, setTimeRange] = useState<TimeRange>('all');

  // The search runs after a short pause, not on every key.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const categories = useMemo(() => facets
    .map((f) => ({ name: f.topic, count: f.n }))
    .sort((a, b) => b.count - a.count), [facets]);
  const allCount = useMemo(() => facets.reduce((n, f) => n + f.n, 0), [facets]);

  const listQuery = useMemo(() => {
    const p = new URLSearchParams();
    if (selectedCategory !== 'all') p.set('topic', selectedCategory);
    if (timeRange !== 'all') p.set('range', timeRange);
    if (debouncedSearch) p.set('q', debouncedSearch);
    return p.toString();
  }, [selectedCategory, timeRange, debouncedSearch]);
  const list = usePagedArticles<Article>('news', initial, listQuery);
  const shown = list.items;
  const filtering = searchQuery !== '' || selectedCategory !== 'all' || timeRange !== 'all';
  const clearAll = () => { setSearchQuery(''); setDebouncedSearch(''); setSelectedCategory('all'); setTimeRange('all'); };

  const handleCategoryChange = (cat: string) => setSelectedCategory(cat);
  const handleSearchChange = (value: string) => setSearchQuery(value);
  const handleTimeChange = (range: TimeRange) => setTimeRange(range);

  return (
    <div className="space-y-5">
      {/* ── Sticky Category Pills ── */}
      <div className="-mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2.5 sm:py-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide pb-1">
          <button
            onClick={() => handleCategoryChange('all')}
            className={`shrink-0 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-xs sm:text-xs font-bold font-jakarta transition-all ${
              selectedCategory === 'all'
                ? 'bg-brand text-white shadow-sm'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            All ({allCount})
          </button>
          {categories.map(cat => (
            <button
              key={cat.name}
              onClick={() => handleCategoryChange(cat.name)}
              className={`shrink-0 px-3 sm:px-4 py-1 sm:py-1.5 rounded-full text-xs sm:text-xs font-bold font-jakarta transition-all ${
                selectedCategory === cat.name
                  ? 'bg-brand text-white shadow-sm'
                  : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* ── Search + Time Filter ── */}
      <div className="space-y-2.5 sm:space-y-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            inputMode="search" enterKeyHint="search" placeholder="Search news..."
            className="w-full pl-9 sm:pl-11 pr-9 sm:pr-10 py-2 sm:py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-brand focus:border-transparent text-sm font-jakarta"
          />
          {searchQuery && (
            <button onClick={() => handleSearchChange('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-full" aria-label="Clear search">
              <X className="w-3.5 h-3.5 text-gray-400" />
            </button>
          )}
        </div>

        {/* Time Filter + Results Count */}
        <div className="flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-0.5 sm:gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-0.5">
            {([
              { value: 'all', label: 'All' },
              { value: 'today', label: 'Today' },
              { value: 'week', label: 'Week' },
              { value: 'month', label: 'Month' },
            ] as { value: TimeRange; label: string }[]).map(t => (
              <button
                key={t.value}
                onClick={() => handleTimeChange(t.value)}
                className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-md text-xs sm:text-xs font-semibold font-jakarta transition-all ${
                  timeRange === t.value
                    ? 'bg-white dark:bg-gray-700 text-navy dark:text-white shadow-sm'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-gray-400 font-jakarta" aria-live="polite">
              {list.loading && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
              {list.total} {list.total === 1 ? 'article' : 'articles'}
            </span>
            {filtering && (
              <button
                onClick={clearAll}
                className="text-xs text-brand font-semibold hover:underline font-jakarta"
              >
                Clear all
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ── Article List ── */}
      {list.loading && shown.length === 0 ? (
        <div className="flex justify-center py-16"><Loader2 className="h-5 w-5 animate-spin text-brand" aria-label="Loading articles" /></div>
      ) : list.failed && shown.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 font-jakarta text-sm mb-2">Couldn&apos;t load articles.</p>
          <button onClick={list.retry} className="text-sm text-brand font-semibold hover:underline">Try again</button>
        </div>
      ) : shown.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-gray-400 font-jakarta text-sm mb-2">No articles found matching your criteria.</p>
          <button
            onClick={clearAll}
            className="text-sm text-brand font-semibold hover:underline"
          >
            Clear all filters
          </button>
        </div>
      ) : (
        <div className={`divide-y divide-gray-100 dark:divide-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl overflow-hidden transition-opacity ${list.loading ? 'opacity-50' : ''}`} aria-busy={list.loading}>
          {shown.map((article, idx) => (
            <IntentLink key={article.slug} href={`/news/${article.slug}`} className="group block">
              <div className="flex gap-4 sm:gap-5 p-4 sm:p-5 bg-white dark:bg-gray-900 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors duration-200 relative">
                {/* Left accent bar on hover */}
                <div className="absolute left-0 top-0 bottom-0 w-0.5 bg-brand scale-y-0 group-hover:scale-y-100 transition-transform duration-300 origin-top" />

                {/* Thumbnail */}
                <div className="shrink-0 w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-gradient-to-br from-brand/10 to-gray-100 dark:from-brand/20 dark:to-gray-800 relative">
                  {(article.thumbnailImage || article.coverImage) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={article.thumbnailImage || article.coverImage}
                      alt={article.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xl font-bold text-brand/30 font-sora select-none">
                      {idx + 1}
                    </div>
                  )}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                  <div>
                    {/* Category + read time */}
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-brand">
                        {article.category?.name || 'News'}
                      </span>
                      {(article.type === 'SPONSORED' || article.isSponsored) && <SponsoredTag />}
                      {article.readTimeMinutes && (
                        <>
                          <span className="text-gray-300 dark:text-gray-600">·</span>
                          <span className="flex items-center gap-1 text-xs text-gray-400 font-jakarta">
                            <Clock className="w-2.5 h-2.5" />
                            {article.readTimeMinutes} min read
                          </span>
                        </>
                      )}
                    </div>

                    {/* Title */}
                    <h3 className="font-sora font-bold text-sm sm:text-[15px] text-navy dark:text-white group-hover:text-brand transition-colors leading-snug line-clamp-2">
                      {article.title}
                    </h3>

                    {/* Excerpt — desktop only */}
                    {article.excerpt && (
                      <p className="hidden sm:block text-xs text-gray-500 dark:text-gray-400 font-jakarta mt-1 line-clamp-1 leading-relaxed">
                        {article.excerpt}
                      </p>
                    )}
                  </div>

                  {/* Author + date + arrow */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-gray-400 font-jakarta">
                      {article.author?.name && (
                        <>
                          <div className="w-4 h-4 rounded-full bg-brand/10 flex items-center justify-center text-xs font-bold text-brand shrink-0">
                            <PersonMark />
                          </div>
                          <span className="font-medium text-gray-500 dark:text-gray-400">
                            {article.author.name}
                          </span>
                          {article.publishedAt && (
                            <>
                              <span className="text-gray-300 dark:text-gray-600">·</span>
                              <span>{formatDate(article.publishedAt)}</span>
                            </>
                          )}
                        </>
                      )}
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-brand opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                  </div>
                </div>
              </div>
            </IntentLink>
          ))}
        </div>
      )}

      {/* ── Load More ── */}
      {list.hasMore && !list.loading && (
        <div className="flex justify-center mt-8">
          <button
            onClick={list.failed ? () => { list.retry(); list.loadMore(); } : list.loadMore}
            disabled={list.loadingMore}
            className="inline-flex items-center gap-2 px-6 py-3 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-bold font-jakarta text-gray-700 dark:text-gray-300 hover:border-brand hover:text-brand transition-colors shadow-sm disabled:opacity-60"
          >
            {list.loadingMore ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <ChevronDown className="w-4 h-4" aria-hidden />}
            {list.failed ? "Couldn't load more. Try again" : `Load more (${list.total - shown.length} remaining)`}
          </button>
        </div>
      )}

      {!list.hasMore && shown.length > 12 && (
        <p className="text-center text-xs text-gray-400 font-jakarta mt-6">
          All {list.total} articles loaded
        </p>
      )}
    </div>
  );
}
