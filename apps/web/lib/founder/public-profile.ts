import { cache } from 'react';
import { sql } from '@/lib/db';
import { cached, invalidateCache } from '@/lib/cache';

/**
 * The public founder page (/founders/<handle>): who may have one, and what it shows.
 *
 * A founder has a public page when all of these hold:
 *   - the account is live (not deleted, deactivated or suspended), and our team hasn't taken the page down,
 *   - "Show my profile publicly" is on in Settings (founder_settings.public_profile, on unless they turn it off),
 *   - there is something public to stand behind it: an approved startup or tool (their own, or one
 *     they accepted a co-founder link to), or a published story.
 * The last rule keeps brand-new and empty accounts off the public site and out of search.
 *
 * Only fields the founder filled in for public view are read here. Email, phone and sign-in details never are.
 */
export interface PublicFounder {
  id: string;
  handle: string;
  name: string;
  headline: string | null;
  role: string | null;
  company: string | null;
  previousCompany: string | null;
  city: string | null;
  bio: string | null;
  avatar: string | null;
  linkedin: string | null;
  twitter: string | null;
  website: string | null;
  github: string | null;
  expertise: string[];
  openTo: string[];
  /** They confirmed an email address at their company (Settings > Company email). Shown as the "Verified founder" tick. */
  emailVerified: boolean;
  /** The year they joined Udyaibase. */
  joinedYear: number | null;
  updatedAt: string;
  startups: { name: string; slug: string; tagline: string | null; logoUrl: string | null; isVerified: boolean; category: string | null; city: string | null; websiteUrl: string | null; stage: string | null; foundedYear: number | null; mine: boolean }[];
  tools: { name: string; slug: string; tagline: string | null; logoUrl: string | null }[];
  posts: { title: string; slug: string; type: string; excerpt: string | null; coverImage: string | null; publishedAt: string | null; readTimeMinutes: number | null }[];
  milestones: { id: string; title: string; type: string; date: string; startupName: string; startupSlug: string }[];
  mentions: { title: string; slug: string; type: string; publishedAt: string | null }[];
  /** Enough written about them for a search result worth showing. Thin pages are served but marked noindex. */
  indexable: boolean;
}

// v2: the stored shape gained fields (GitHub, open to, joined year). A new name, so no page reads an old-shape copy.
const key = (handle: string) => `founder:public:v3:${handle}`;

/** Where a published piece lives on the site. */
export function articlePath(type: string, slug: string): string {
  if (type === 'NEWS') return `/news/${slug}`;
  if (type === 'OPINION') return `/opinions/${slug}`;
  return `/stories/${slug}`;
}

/** The founder's page data, or null when they have no public page (see the rules above). Cached for five minutes. */
export const getPublicFounder = cache(loadPublicFounder);

async function loadPublicFounder(handle: string): Promise<PublicFounder | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(handle)) return null;
  return cached(key(handle), { ttl: 300, staleTtl: 600 }, async () => {
    const rows: any[] = await sql`
      SELECT fu.id, fu.handle, fu.name, fu.headline, fu.role, fu.company, fu."previousCompany", fu.city, fu.bio, fu.avatar,
             fu.linkedin, fu.twitter, fu.website, fu.github, fu.expertise, fu."openTo",
             (fu."companyEmailVerified" = true AND fu."accessVerifiedAt" IS NOT NULL) AS "emailVerified",
             EXTRACT(YEAR FROM fu."createdAt")::int AS "joinedYear", fu."updatedAt"::text AS "updatedAt"
      FROM "FounderUser" fu
      WHERE fu.handle = ${handle}
        AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
        AND COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id LIMIT 1), true)
      LIMIT 1
    `;
    const fu = rows[0];
    if (!fu) return null;

    const [startups, tools, posts, milestones] = await Promise.all([
      sql`
        SELECT s.name, s.slug, s.tagline, s."logoUrl", s."isVerified", s.category, s."headquartersCity" AS city, s."websiteUrl",
               s.stage::text AS stage, s."foundedYear", (s."ownerId" = ${fu.id} OR s."claimedBy" = ${fu.id}) AS mine
        FROM "Startup" s
        WHERE s."isApproved" = true AND s."deletedAt" IS NULL
          AND (s."ownerId" = ${fu.id} OR s."claimedBy" = ${fu.id}
               -- or a co-founder link they accepted
               OR EXISTS (SELECT 1 FROM "StartupCofounder" c WHERE c."startupId" = s.id AND c."founderId" = ${fu.id} AND c.status = 'ACCEPTED'))
        ORDER BY (s."ownerId" = ${fu.id} OR s."claimedBy" = ${fu.id}) DESC, s."isVerified" DESC, s."createdAt" ASC
        LIMIT 12
      `,
      sql`
        SELECT name, slug, tagline, "logoUrl"
        FROM "AiTool"
        WHERE "ownerId" = ${fu.id} AND (status = 'APPROVED' OR status = 'FEATURED') AND "deletedAt" IS NULL
        ORDER BY "createdAt" ASC
        LIMIT 12
      `,
      sql`
        SELECT title, slug, type, excerpt, "coverImage", "publishedAt"::text AS "publishedAt", "readTimeMinutes"
        FROM "Article"
        WHERE "founderAuthorId" = ${fu.id} AND status = 'PUBLISHED' AND "deletedAt" IS NULL
        ORDER BY "publishedAt" DESC NULLS LAST
        LIMIT 12
      `,
      sql`
        SELECT m.id, m.title, m.type, m.date::text AS date, s.name AS "startupName", s.slug AS "startupSlug"
        FROM "FounderMilestone" m
        JOIN "Startup" s ON s.id = m."startupId" AND s."isApproved" = true AND s."deletedAt" IS NULL
        WHERE m."founderId" = ${fu.id} AND m."isPublic" = true AND m.status = 'ACTIVE'
        ORDER BY m.date DESC
        LIMIT 6
      `,
    ]) as any[][];

    // Nothing public to stand behind the page yet: no page.
    if (!startups.length && !tools.length && !posts.length) return null;

    // Coverage: published pieces by others that tag them by name, or tag one of their startups. A tag they removed
    // from themselves doesn't count.
    const mentions: any[] = await sql`
      SELECT DISTINCT a.title, a.slug, a.type, a."publishedAt"::text AS "publishedAt"
      FROM "Article" a
      WHERE a.status = 'PUBLISHED' AND a."deletedAt" IS NULL
        AND (a."founderAuthorId" IS NULL OR a."founderAuthorId" <> ${fu.id})
        AND (
          EXISTS (SELECT 1 FROM "ArticleFounderMention" fm WHERE fm."articleId" = a.id AND fm."founderId" = ${fu.id} AND fm."removedAt" IS NULL)
          OR EXISTS (
            SELECT 1 FROM "ArticleStartupMention" sm JOIN "Startup" s ON s.id = sm."startupId"
            WHERE sm."articleId" = a.id AND (s."ownerId" = ${fu.id} OR s."claimedBy" = ${fu.id}) AND s."isApproved" = true AND s."deletedAt" IS NULL
          )
        )
      ORDER BY "publishedAt" DESC NULLS LAST
      LIMIT 8
    `;

    return {
      ...fu,
      expertise: Array.isArray(fu.expertise) ? fu.expertise : [],
      openTo: Array.isArray(fu.openTo) ? fu.openTo : [],
      startups, tools, posts, milestones, mentions,
      indexable: !!((fu.bio && fu.bio.trim().length >= 40) || (fu.headline && fu.headline.trim())),
    } as PublicFounder;
  });
}

/** A founder changed something the public page shows: drop the cached copies (current handle and, if it changed, the old one). */
export async function forgetPublicFounder(...handles: (string | null | undefined)[]): Promise<void> {
  const keys = handles.filter((h): h is string => !!h).map(key);
  if (keys.length) await invalidateCache(...keys);
}

/** The handle a founder moved to, when `handle` is one they used before. For redirecting old addresses. */
export async function currentHandleFor(oldHandle: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(oldHandle)) return null;
  const rows: any[] = await sql`
    SELECT fu.handle FROM "FounderHandleHistory" h
    JOIN "FounderUser" fu ON fu.id = h."founderId"
    WHERE h.handle = ${oldHandle} AND fu.handle IS NOT NULL
    LIMIT 1
  `;
  return rows[0]?.handle ?? null;
}

/** The handle for a founder id (the old /authors/founder-<id> addresses redirect through this). */
export async function handleForFounderId(id: string): Promise<string | null> {
  const rows: any[] = await sql`SELECT handle FROM "FounderUser" WHERE id = ${id} AND "deletedAt" IS NULL LIMIT 1`;
  return rows[0]?.handle ?? null;
}

export interface FounderCard {
  handle: string; name: string; headline: string | null; role: string | null; city: string | null; avatar: string | null;
  expertise: string[]; startupName: string | null; startupSlug: string | null; verified: boolean; emailVerified: boolean;
}
export const FOUNDERS_PER_PAGE = 24;

/**
 * The founders directory (/founders): everyone with a public page, fuller profiles first. `q` matches the name,
 * headline or startup; `city` and `topic` match exactly (ignoring case). Same rules as the page itself.
 */
export async function listPublicFounders(opts: { q?: string; city?: string; topic?: string; page?: number }): Promise<{ founders: FounderCard[]; total: number; cities: string[] }> {
  const q = (opts.q ?? '').trim().slice(0, 60);
  const city = (opts.city ?? '').trim().slice(0, 60);
  const topic = (opts.topic ?? '').trim().slice(0, 40);
  const page = Math.max(1, Math.min(500, Math.floor(opts.page ?? 1)));
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const cacheKey = `founder:directory:v2:${JSON.stringify([q.toLowerCase(), city.toLowerCase(), topic.toLowerCase(), page])}`;
  return cached(cacheKey, { ttl: 300, staleTtl: 600 }, async () => {
    const rows: any[] = await sql`
      WITH eligible AS (
        SELECT fu.id, fu.handle, fu.name, fu.headline, fu.role, fu.city, fu.avatar, fu.expertise, fu.bio, fu."updatedAt",
               (fu."companyEmailVerified" = true AND fu."accessVerifiedAt" IS NOT NULL) AS "emailVerified",
               st.name AS "startupName", st.slug AS "startupSlug", COALESCE(st."isVerified", false) AS verified
        FROM "FounderUser" fu
        LEFT JOIN LATERAL (
          SELECT s.name, s.slug, s."isVerified" FROM "Startup" s
          WHERE s."isApproved" = true AND s."deletedAt" IS NULL
            AND (s."ownerId" = fu.id OR s."claimedBy" = fu.id
                 OR EXISTS (SELECT 1 FROM "StartupCofounder" c WHERE c."startupId" = s.id AND c."founderId" = fu.id AND c.status = 'ACCEPTED'))
          ORDER BY (s."ownerId" = fu.id OR s."claimedBy" = fu.id) DESC, s."isVerified" DESC, s."createdAt" ASC
          LIMIT 1
        ) st ON true
        WHERE fu.handle IS NOT NULL
          AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
          AND COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id LIMIT 1), true)
          AND (
            st.slug IS NOT NULL
            OR EXISTS (SELECT 1 FROM "AiTool" t WHERE t."ownerId" = fu.id AND (t.status = 'APPROVED' OR t.status = 'FEATURED') AND t."deletedAt" IS NULL)
            OR EXISTS (SELECT 1 FROM "Article" a WHERE a."founderAuthorId" = fu.id AND a.status = 'PUBLISHED' AND a."deletedAt" IS NULL)
          )
      ),
      filtered AS (
        SELECT * FROM eligible e
        WHERE (${q} = '' OR e.name ILIKE ${pattern} OR e.headline ILIKE ${pattern} OR e."startupName" ILIKE ${pattern})
          AND (${city} = '' OR lower(e.city) = lower(${city}))
          AND (${topic} = '' OR EXISTS (SELECT 1 FROM unnest(e.expertise) x WHERE lower(x) = lower(${topic})))
      )
      SELECT f.handle, f.name, f.headline, f.role, f.city, f.avatar, f.expertise, f."startupName", f."startupSlug", f.verified, f."emailVerified",
             (SELECT count(*)::int FROM filtered) AS total,
             (SELECT array_agg(DISTINCT c ORDER BY c) FROM (SELECT initcap(lower(trim(city))) AS c FROM eligible WHERE trim(COALESCE(city, '')) <> '') cc) AS cities
      FROM filtered f
      ORDER BY (f.avatar IS NOT NULL)::int + (length(trim(COALESCE(f.bio, ''))) >= 40)::int + (trim(COALESCE(f.headline, '')) <> '')::int DESC,
               f.verified DESC, f."updatedAt" DESC
      LIMIT ${FOUNDERS_PER_PAGE} OFFSET ${(page - 1) * FOUNDERS_PER_PAGE}
    `;
    // With no rows on this page the totals aren't in the result: ask once more, cheaply, only for the city list.
    let cities: string[] = rows[0]?.cities ?? [];
    if (!rows.length) {
      const c: any[] = await sql`
        SELECT DISTINCT initcap(lower(trim(fu.city))) AS c FROM "FounderUser" fu
        WHERE trim(COALESCE(fu.city, '')) <> '' AND fu.handle IS NOT NULL AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL
          AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
          AND COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id LIMIT 1), true)
        ORDER BY 1 LIMIT 60
      `;
      cities = c.map((r) => r.c);
    }
    return {
      founders: rows.map(({ total: _t, cities: _c, ...f }) => ({ ...f, expertise: Array.isArray(f.expertise) ? f.expertise : [] })) as FounderCard[],
      total: rows[0]?.total ?? 0,
      cities: (cities ?? []).slice(0, 60),
    };
  });
}
