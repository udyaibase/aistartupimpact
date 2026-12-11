import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';

// lib/articles/list builds SQL fragments when it loads; no database is needed for the filter parser.
vi.mock('@/lib/db', () => ({ sql: () => ({}) }));

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('list filters from the address', async () => {
  const { parseListFilters } = await import('@/lib/articles/list');
  const from = (q: string) => { const p = new URLSearchParams(q); return parseListFilters((k) => p.get(k)); };

  it('unknown values fall back to "all"', () => {
    expect(from('from=everyone&range=forever')).toMatchObject({ source: 'all', range: 'all' });
    expect(from('')).toMatchObject({ source: 'all', range: 'all', topic: undefined, q: undefined, exclude: undefined });
  });

  it('keeps the known ones, trimmed and capped', () => {
    expect(from('from=founders&range=week&topic=%20Ecosystem%20News%20&q=%20robots%20')).toMatchObject({
      source: 'founders', range: 'week', topic: 'Ecosystem News', q: 'robots',
    });
    expect(from(`q=${'a'.repeat(500)}`).q).toHaveLength(120);
  });

  it('leaves out at most five featured stories', () => {
    expect(from('exclude=a,b,,c,d,e,f,g').exclude).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('lists load a page at a time, not everything at once', () => {
  it('Stories and News send only their first page with the page', () => {
    for (const page of ['app/(public)/stories/page.tsx', 'app/(public)/news/page.tsx']) {
      const s = src(page);
      expect(s).toContain('listArticles(');
      expect(s).not.toMatch(/getArticlesDirect\(\{[^}]*limit: (50|100)/);
    }
    expect(src('lib/articles/list.ts')).toMatch(/export const ARTICLE_PAGE_SIZE = 12;/);
  });

  it('their filters run in the database, and the rest comes from the list API', () => {
    expect(src('components/StoriesListClient.tsx')).toContain("usePagedArticles<Story>('stories'");
    expect(src('components/ArticlesListClient.tsx')).toContain("usePagedArticles<Article>('news'");
    expect(src('components/shared/usePagedArticles.ts')).toContain('/api/article-list?');
    // No client-side filtering over a full list any more.
    expect(src('components/ArticlesListClient.tsx')).not.toContain('isWithinRange');
  });

  it('the list API only serves the two public lists', () => {
    const route = src('app/api/article-list/route.ts');
    expect(route).toContain('LIST_KINDS.includes(kind)');
    expect(route).toContain('checkRateLimit(');
    expect(src('lib/articles/list.ts')).toMatch(/a\.status = 'PUBLISHED' AND a\."deletedAt" IS NULL/);
  });

  it('a search term is matched literally', () => {
    expect(src('lib/articles/list.ts')).toMatch(/const likeTerm = \(q: string\) => `%\$\{q\.replace\(\/\[\\\\%_\]\/g/);
  });

  it('Events fetches one batch at a time with a fixed order', () => {
    const s = src('lib/events/search.ts');
    expect(s).not.toContain('LIMIT 100');
    expect(s).toMatch(/LIMIT \$\{[^}]+\} OFFSET \$\{[^}]+\}/);
    expect(s).toContain('e.id ASC');
    expect(src('app/api/events/search/route.ts')).toContain("searchParams.get(\"offset\")");
    expect(src('components/events/EventListClient.tsx')).not.toContain('events.slice(0, visibleCount)');
  });

  it('the Funding dashboard fetches its rounds after the page, instead of carrying them', () => {
    const page = src('app/(public)/funding/page.tsx');
    expect(page).toContain('<FundingDashboardLoader />');
    expect(page).not.toMatch(/<FundingDashboard data=/);
    expect(src('app/(public)/funding/FundingDashboardLoader.tsx')).toContain("fetch('/api/funding/rounds')");
  });
});
