import { sql } from '@/lib/db';
import { NEWS_EDITORIAL_TYPES } from '@/lib/seo';

/**
 * The /stories and /news lists, one page at a time. Filtering happens in the database, so a visitor downloads
 * only the stories they see, and every story stays reachable however many there are (no hidden cap).
 */
export type ListKind = 'stories' | 'news';
export const LIST_KINDS: ListKind[] = ['stories', 'news'];
export const ARTICLE_PAGE_SIZE = 12;

const TYPES: Record<ListKind, string[]> = {
  stories: ['STORY', 'FOUNDER_STORY'],
  news: NEWS_EDITORIAL_TYPES,
};

export type StorySource = 'all' | 'founders' | 'editorial';
export type NewsRange = 'all' | 'today' | 'week' | 'month';

export interface ArticleListFilters {
  /** Stories: who wrote it. */
  source?: StorySource;
  /** Stories: topic; news: category. The label shown on the card ("General" / "Founder Journeys" / "Editorial" when it has none). */
  topic?: string;
  q?: string;
  /** News: how recent. */
  range?: NewsRange;
  /** Slugs left out of the list (the featured stories shown above it). */
  exclude?: string[];
}

const clean = (s: string | null | undefined, max = 120) => (s ?? '').trim().slice(0, max);
/** A search term matched literally: % and _ are not wildcards. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/** Read the list filters from a URL (the API) in one place, so the page and the API agree. */
export function parseListFilters(get: (key: string) => string | null): ArticleListFilters {
  const source = get('from');
  const range = get('range');
  const exclude = clean(get('exclude'), 400);
  return {
    source: source === 'founders' || source === 'editorial' ? source : 'all',
    topic: clean(get('topic'), 80) || undefined,
    q: clean(get('q')) || undefined,
    range: range === 'today' || range === 'week' || range === 'month' ? range : 'all',
    exclude: exclude ? exclude.split(',').filter(Boolean).slice(0, 5) : undefined,
  };
}

// The same author rules as getArticlesDirect: a founder's own story shows the founder (or their startup).
const founderPublic = sql`COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id), true)`;
const topicOf = (kind: ListKind) => kind === 'stories'
  ? sql`COALESCE(c.name, CASE WHEN a."founderAuthorId" IS NOT NULL THEN 'Founder Journeys' ELSE 'Editorial' END)`
  : sql`COALESCE(c.name, 'General')`;

function whereFor(kind: ListKind, f: ArticleListFilters, withTopic = true) {
  const q = f.q ? likeTerm(f.q) : null;
  return sql`
    a.status = 'PUBLISHED' AND a."deletedAt" IS NULL AND a.type::text = ANY(${TYPES[kind]}::text[])
    ${f.source === 'founders' ? sql`AND a."founderAuthorId" IS NOT NULL` : sql``}
    ${f.source === 'editorial' ? sql`AND a."founderAuthorId" IS NULL` : sql``}
    ${withTopic && f.topic ? sql`AND ${topicOf(kind)} = ${f.topic}` : sql``}
    ${q ? (kind === 'stories'
      ? sql`AND (a.title ILIKE ${q} OR a.excerpt ILIKE ${q} OR fu.name ILIKE ${q} OR st.name ILIKE ${q} OR u.name ILIKE ${q})`
      : sql`AND (a.title ILIKE ${q} OR a.excerpt ILIKE ${q})`) : sql``}
    ${f.range === 'today' ? sql`AND (a."publishedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date` : sql``}
    ${f.range === 'week' ? sql`AND a."publishedAt" >= NOW() - interval '7 days'` : sql``}
    ${f.range === 'month' ? sql`AND a."publishedAt" >= NOW() - interval '1 month'` : sql``}
    ${f.exclude?.length ? sql`AND NOT (a.slug = ANY(${f.exclude}::text[]))` : sql``}
  `;
}

const JOINS = sql`
  LEFT JOIN "User" u ON u.id = a."authorId"
  LEFT JOIN "FounderUser" fu ON fu.id = a."founderAuthorId" AND fu."deletedAt" IS NULL
  LEFT JOIN "Startup" st ON st.id = a."startupId"
  LEFT JOIN "Category" c ON c.id = a."categoryId"
`;

/** One page of the list, newest first, and how many match in all. */
export async function listArticles(kind: ListKind, f: ArticleListFilters, { offset = 0, limit = ARTICLE_PAGE_SIZE } = {}) {
  const rows = (await sql`
    SELECT
      a.id, a.title, a.slug, a.type, a.excerpt, a."coverImage", a."thumbnailImage",
      a."readTimeMinutes", a."isFeatured", a."isSponsored",
      a."publishedAt"::text AS "publishedAt",
      COALESCE(CASE WHEN a."founderAuthorId" IS NOT NULL THEN COALESCE(CASE WHEN ${founderPublic} THEN fu.name END, st.name) END, u.name) AS "authorName",
      c.name AS "categoryName",
      (a."founderAuthorId" IS NOT NULL) AS "founderWritten",
      CASE WHEN a."founderAuthorId" IS NOT NULL THEN CASE WHEN ${founderPublic} THEN fu.avatar END ELSE u.avatar END AS "authorAvatar",
      st.name AS "startupName", st.slug AS "startupSlug", st."logoUrl" AS "startupLogo",
      COUNT(*) OVER()::int AS "totalCount"
    FROM "Article" a
    ${JOINS}
    WHERE ${whereFor(kind, f)}
    ORDER BY a."publishedAt" DESC NULLS LAST, a.id DESC
    LIMIT ${Math.min(Math.max(limit, 1), 48)} OFFSET ${Math.max(offset, 0)}
  `) as Record<string, any>[];
  const total = rows[0]?.totalCount ?? (offset > 0 ? null : 0);
  const items: Record<string, any>[] = rows.map(({ totalCount: _t, ...a }) => ({
    ...a,
    author: { name: a.authorName, avatar: a.authorAvatar || null },
    category: { name: a.categoryName },
  }));
  return { items, total: total as number | null };
}

/**
 * Counts for the filter chips: per topic (category) and per author kind, so the chips can show numbers without
 * the whole list being sent. Ignores the search box and the chosen topic, like the chips did before.
 */
export async function articleFacets(kind: ListKind) {
  const rows = (await sql`
    SELECT ${topicOf(kind)} AS topic, (a."founderAuthorId" IS NOT NULL) AS founder, COUNT(*)::int AS n
    FROM "Article" a
    LEFT JOIN "Category" c ON c.id = a."categoryId"
    WHERE a.status = 'PUBLISHED' AND a."deletedAt" IS NULL AND a.type::text = ANY(${TYPES[kind]}::text[])
    GROUP BY 1, 2
  `) as { topic: string; founder: boolean; n: number }[];
  return rows;
}
export type ArticleFacetRow = Awaited<ReturnType<typeof articleFacets>>[number];

/** The newest featured stories (up to `n`), for the top of the list. */
export async function featuredArticles(kind: ListKind, n: number) {
  const rows = (await sql`
    SELECT a.slug FROM "Article" a
    WHERE ${whereFor(kind, {})} AND a."isFeatured" = true
    ORDER BY a."publishedAt" DESC NULLS LAST, a.id DESC
    LIMIT ${n}
  `) as { slug: string }[];
  return rows.map((r) => r.slug);
}

/** The full rows for a few slugs, in the given order. */
export async function articlesBySlugs(kind: ListKind, slugs: string[]) {
  if (!slugs.length) return [];
  const rows = (await sql`
    SELECT
      a.id, a.title, a.slug, a.type, a.excerpt, a."coverImage", a."thumbnailImage",
      a."readTimeMinutes", a."isFeatured", a."isSponsored",
      a."publishedAt"::text AS "publishedAt",
      COALESCE(CASE WHEN a."founderAuthorId" IS NOT NULL THEN COALESCE(CASE WHEN ${founderPublic} THEN fu.name END, st.name) END, u.name) AS "authorName",
      c.name AS "categoryName",
      (a."founderAuthorId" IS NOT NULL) AS "founderWritten",
      CASE WHEN a."founderAuthorId" IS NOT NULL THEN CASE WHEN ${founderPublic} THEN fu.avatar END ELSE u.avatar END AS "authorAvatar",
      st.name AS "startupName", st.slug AS "startupSlug", st."logoUrl" AS "startupLogo"
    FROM "Article" a
    ${JOINS}
    WHERE ${whereFor(kind, {})} AND a.slug = ANY(${slugs}::text[])
  `) as Record<string, any>[];
  const bySlug = new Map(rows.map((a) => [a.slug, {
    ...a,
    author: { name: a.authorName, avatar: a.authorAvatar || null },
    category: { name: a.categoryName },
  }]));
  return slugs.map((s) => bySlug.get(s)).filter(Boolean) as Record<string, any>[];
}
