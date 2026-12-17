import { sql } from '@/lib/db';
import { cached } from '@/lib/cache';

/**
 * Sitemaps for sections that can outgrow one file. Google reads at most 50,000 links per sitemap file.
 *
 * Each section keeps its usual address (/startups/sitemap.xml and so on) with its newest SITEMAP_PART_SIZE pages.
 * Anything beyond that is served in further parts at /sitemap-more/<section>/<part> (part 2, 3, ...), and
 * robots.txt lists those parts only once they exist. So nothing changes for a small site, and a large one is
 * still fully listed.
 */

export const SITEMAP_PART_SIZE = 45_000;
export const SITEMAP_SECTIONS = ['startups', 'jobs', 'tools'] as const;
export type SitemapSection = (typeof SITEMAP_SECTIONS)[number];
export const isSitemapSection = (s: string): s is SitemapSection => (SITEMAP_SECTIONS as readonly string[]).includes(s);

export interface SitemapLink { slug: string; lastModified: Date }

/** How many public pages a section has. */
async function countOf(section: SitemapSection): Promise<number> {
  const rows = section === 'startups'
    ? await sql`SELECT COUNT(*)::int AS n FROM "Startup" WHERE "isApproved" = true AND "deletedAt" IS NULL`
    : section === 'tools'
      ? await sql`SELECT COUNT(*)::int AS n FROM "AiTool" WHERE (status = 'APPROVED' OR status = 'FEATURED') AND "deletedAt" IS NULL`
      : await sql`SELECT COUNT(*)::int AS n FROM "JobBoardListing" WHERE status = 'OPEN' AND "moderationHold" = false AND "deletedAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt" > NOW())`;
  return Number((rows[0] as { n?: number } | undefined)?.n ?? 0);
}

/** Further parts each section needs beyond its first file, e.g. { startups: [2, 3] }. Kept for an hour; empty on any error. */
export async function extraSitemapParts(): Promise<Record<SitemapSection, number[]>> {
  const none = { startups: [], jobs: [], tools: [] } as Record<SitemapSection, number[]>;
  try {
    const counts = await cached('seo:sitemap-counts', { ttl: 3600, staleTtl: 3600 }, async () =>
      Object.fromEntries(await Promise.all(SITEMAP_SECTIONS.map(async (s) => [s, await countOf(s)] as const))) as Record<SitemapSection, number>);
    for (const s of SITEMAP_SECTIONS) none[s] = partsFor(counts[s] ?? 0);
  } catch { /* robots.txt and the first files still work */ }
  return none;
}

/** Part numbers after the first, for a section with `count` pages: 45,000 → none; 45,001 → [2]; 100,000 → [2, 3]. */
export function partsFor(count: number): number[] {
  const parts = Math.ceil(Math.max(0, count) / SITEMAP_PART_SIZE);
  return Array.from({ length: Math.max(0, parts - 1) }, (_, i) => i + 2);
}

/** The pages of one part (1 = the newest SITEMAP_PART_SIZE). The order is fixed, so parts never overlap. */
export async function sitemapLinks(section: SitemapSection, part: number): Promise<SitemapLink[]> {
  const offset = (Math.max(1, Math.floor(part)) - 1) * SITEMAP_PART_SIZE;
  const rows = section === 'startups'
    ? await sql`SELECT slug, "updatedAt" AS at FROM "Startup" WHERE "isApproved" = true AND "deletedAt" IS NULL
                ORDER BY "updatedAt" DESC, id LIMIT ${SITEMAP_PART_SIZE} OFFSET ${offset}`
    : section === 'tools'
      ? await sql`SELECT slug, "updatedAt" AS at FROM "AiTool" WHERE (status = 'APPROVED' OR status = 'FEATURED') AND "deletedAt" IS NULL
                  ORDER BY "updatedAt" DESC, id LIMIT ${SITEMAP_PART_SIZE} OFFSET ${offset}`
      : await sql`SELECT slug, COALESCE("updatedAt", "createdAt") AS at FROM "JobBoardListing"
                  WHERE status = 'OPEN' AND "moderationHold" = false AND "deletedAt" IS NULL AND ("expiresAt" IS NULL OR "expiresAt" > NOW())
                  ORDER BY "publishedAt" DESC NULLS LAST, id LIMIT ${SITEMAP_PART_SIZE} OFFSET ${offset}`;
  return (rows as { slug: string; at: string | Date }[]).map((r) => ({ slug: r.slug, lastModified: new Date(r.at) }));
}

const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

/** One sitemap file as XML. */
export function sitemapXml(siteUrl: string, section: SitemapSection, links: SitemapLink[]): string {
  const base = `${siteUrl.replace(/\/$/, '')}/${section}/`;
  const urls = links.map((l) => `<url><loc>${xml(base + encodeURIComponent(l.slug))}</loc>${Number.isNaN(l.lastModified.getTime()) ? '' : `<lastmod>${l.lastModified.toISOString()}</lastmod>`}</url>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}
