import { cache } from 'react';
import { sql } from '@/lib/db';
import { articlePath } from '@/lib/seo';

/**
 * Everything the /startups front page shows, in one call. Each part fails on its own: a broken query hides its
 * section instead of the whole page. Only approved, not deleted startups appear anywhere.
 */

/** A sector needs at least this many startups to get its own card. */
export const MIN_SECTOR_SIZE = 2;
/** Sector cards on the page. */
export const SECTOR_CARDS = 8;
/** How far back "recently funded" looks. */
export const RECENT_ROUND_DAYS = 90;

export type HubStartup = {
  name: string;
  slug: string;
  tagline: string | null;
  logoUrl: string | null;
  stage: string;
  city: string | null;
  category: string | null;
  isVerified: boolean;
  /** Sum of the startup's recorded rounds, in whole dollars. 0 when none are recorded. */
  totalUsd: number;
};

export type HubSector = { name: string; count: number; top: HubStartup[] };
export type HubRound = {
  slug: string | null;
  roundType: string;
  amountInr: string | null;
  amountUsd: string | null;
  announcedAt: string;
  leadInvestors: string[];
  startup: HubStartup;
};
/** `titles` are the two newest open roles, so the card can say what the company is hiring for. */
export type HubHiring = { startup: HubStartup; openJobs: number; employerSlug: string; titles: string[] };
export type HubStory = { title: string; href: string; type: string; publishedAt: string; startup: HubStartup };
export type HubCount = { name: string; count: number };

export type StartupsHub = {
  total: number;
  sectorCount: number;
  cityCount: number;
  /** Startups with a headquarters city: the base for each city's share. */
  withCity: number;
  /** Every sector in use with its size, biggest first: the search box's sector picker and the full sector list. */
  sectorList: HubCount[];
  sectors: HubSector[];
  rounds: HubRound[];
  hiring: HubHiring[];
  cities: HubCount[];
  stages: HubCount[];
  stories: HubStory[];
  newest: HubStartup[];
};

const LIVE = sql`s."deletedAt" IS NULL AND s."isApproved" = true`;
const STARTUP_COLS = sql`
  s.name, s.slug, s.tagline, s."logoUrl", s.stage::text AS stage, s."headquartersCity" AS city, s.category, s."isVerified",
  COALESCE((SELECT SUM(fr."amountUsd") FROM "FundingRound" fr WHERE fr."startupId" = s.id), 0) / 100 AS "totalUsd"`;

function toStartup(r: any): HubStartup {
  return {
    name: String(r.name ?? '').trim(),
    slug: r.slug,
    tagline: r.tagline || null,
    logoUrl: r.logoUrl || null,
    stage: r.stage,
    city: r.city ? String(r.city).trim() : null,
    category: r.category || null,
    isVerified: !!r.isVerified,
    totalUsd: Number(r.totalUsd) || 0,
  };
}

async function part<T>(label: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    console.error(`startups hub ${label}:`, e instanceof Error ? e.message : e);
    return fallback;
  }
}

/** Funding stages in the order a company grows through them; anything else keeps its count order after these. */
const STAGE_ORDER = [
  'BOOTSTRAPPED', 'IDEA', 'PRE_SEED', 'SEED', 'PRE_SERIES_A', 'SERIES_A', 'PRE_SERIES_B', 'SERIES_B', 'PRE_SERIES_C',
  'SERIES_C', 'PRE_SERIES_D', 'SERIES_D', 'SERIES_E', 'SERIES_F', 'SERIES_G', 'SERIES_I', 'SERIES_J', 'GROWTH', 'PUBLIC',
];
export function sortStages(stages: HubCount[]): HubCount[] {
  const at = (s: string) => {
    const i = STAGE_ORDER.indexOf(s);
    return i === -1 ? STAGE_ORDER.length : i;
  };
  return [...stages].sort((a, b) => at(a.name) - at(b.name));
}

/** Once per page build: the page and its title both ask for it, and it is nine queries. */
export const getStartupsHub = cache(loadStartupsHub);

async function loadStartupsHub(): Promise<StartupsHub> {
  const [totals, sectorList, sectorRows, rounds, hiring, cities, stages, stories, newest] = await Promise.all([
    part('totals', { total: 0, sectorCount: 0, cityCount: 0, withCity: 0 }, async () => {
      const rows = await sql`
        SELECT COUNT(*)::int AS total,
               COUNT(DISTINCT s.category) FILTER (WHERE COALESCE(s.category, '') <> '')::int AS "sectorCount",
               COUNT(DISTINCT lower(trim(s."headquartersCity"))) FILTER (WHERE COALESCE(s."headquartersCity", '') <> '')::int AS "cityCount",
               COUNT(*) FILTER (WHERE COALESCE(trim(s."headquartersCity"), '') <> '')::int AS "withCity"
        FROM "Startup" s WHERE ${LIVE}`;
      const r: any = rows[0] ?? {};
      return { total: Number(r.total) || 0, sectorCount: Number(r.sectorCount) || 0, cityCount: Number(r.cityCount) || 0, withCity: Number(r.withCity) || 0 };
    }),

    part('sectorList', [] as HubCount[], async () => {
      const rows = await sql`
        SELECT s.category AS name, COUNT(*)::int AS count FROM "Startup" s WHERE ${LIVE} AND COALESCE(s.category, '') <> ''
        GROUP BY s.category ORDER BY count DESC, s.category ASC LIMIT 60`;
      return (rows as any[]).map((r) => ({ name: String(r.name), count: Number(r.count) }));
    }),

    // Biggest sectors, each with its three best-funded startups (verified first on a tie).
    part('sectors', [] as HubSector[], async () => {
      const rows = await sql`
        WITH sizes AS (
          SELECT s.category AS name, COUNT(*)::int AS count
          FROM "Startup" s WHERE ${LIVE} AND COALESCE(s.category, '') <> ''
          GROUP BY s.category HAVING COUNT(*) >= ${MIN_SECTOR_SIZE}
          ORDER BY count DESC, name ASC LIMIT ${SECTOR_CARDS}
        ),
        ranked AS (
          SELECT ${STARTUP_COLS},
                 ROW_NUMBER() OVER (PARTITION BY s.category ORDER BY
                   COALESCE((SELECT SUM(fr."amountUsd") FROM "FundingRound" fr WHERE fr."startupId" = s.id), 0) DESC,
                   s."isVerified" DESC, s."createdAt" DESC) AS rn
          FROM "Startup" s WHERE ${LIVE} AND s.category IN (SELECT name FROM sizes)
        )
        SELECT z.name AS "sectorName", z.count AS "sectorCount", r.*
        FROM sizes z JOIN ranked r ON r.category = z.name AND r.rn <= 3
        ORDER BY z.count DESC, z.name ASC, r.rn ASC`;
      const out: HubSector[] = [];
      for (const r of rows as any[]) {
        let sec = out.find((x) => x.name === r.sectorName);
        if (!sec) out.push((sec = { name: r.sectorName, count: Number(r.sectorCount), top: [] }));
        sec.top.push(toStartup(r));
      }
      return out;
    }),

    part('rounds', [] as HubRound[], async () => {
      const rows = await sql`
        SELECT fr.slug AS "roundSlug", fr."roundType", fr."amountInr"::text AS "amountInr", fr."amountUsd"::text AS "amountUsd",
               fr."announcedAt", fr."leadInvestors", ${STARTUP_COLS}
        FROM "FundingRound" fr JOIN "Startup" s ON s.id = fr."startupId"
        WHERE ${LIVE} AND fr."announcedAt" > NOW() - make_interval(days => ${RECENT_ROUND_DAYS}) AND fr."announcedAt" <= NOW()
        ORDER BY fr."announcedAt" DESC LIMIT 6`;
      return (rows as any[]).map((r) => ({
        slug: r.roundSlug || null,
        roundType: r.roundType,
        amountInr: r.amountInr,
        amountUsd: r.amountUsd,
        announcedAt: new Date(r.announcedAt).toISOString(),
        leadInvestors: (r.leadInvestors || []).filter(Boolean),
        startup: toStartup(r),
      }));
    }),

    // Startups with open jobs on the AI Jobs board (the same rules the jobs pages use for "open").
    part('hiring', [] as HubHiring[], async () => {
      const rows = await sql`
        SELECT e.slug AS "employerSlug", COUNT(jl.id)::int AS "openJobs",
               (ARRAY_AGG(jl.title ORDER BY jl."publishedAt" DESC NULLS LAST))[1:2] AS titles, ${STARTUP_COLS}
        FROM "JobBoardListing" jl
        JOIN "JobBoardEmployer" e ON e.id = jl."employerId"
        JOIN "Startup" s ON s.id = e."startupId"
        WHERE ${LIVE} AND jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL AND jl."isGeneral" = false
          AND (jl."expiresAt" IS NULL OR jl."expiresAt" > NOW())
        GROUP BY e.slug, s.id
        ORDER BY "openJobs" DESC, MAX(jl."publishedAt") DESC NULLS LAST LIMIT 6`;
      return (rows as any[]).map((r) => ({ startup: toStartup(r), openJobs: Number(r.openJobs), employerSlug: r.employerSlug, titles: Array.isArray(r.titles) ? r.titles.filter(Boolean).map(String) : [] }));
    }),

    part('cities', [] as HubCount[], async () => {
      const rows = await sql`
        SELECT MIN(trim(s."headquartersCity")) AS name, COUNT(*)::int AS count
        FROM "Startup" s WHERE ${LIVE} AND COALESCE(trim(s."headquartersCity"), '') <> ''
        GROUP BY lower(trim(s."headquartersCity")) ORDER BY count DESC, name ASC LIMIT 8`;
      return (rows as any[]).map((r) => ({ name: r.name, count: Number(r.count) }));
    }),

    part('stages', [] as HubCount[], async () => {
      const rows = await sql`SELECT s.stage::text AS name, COUNT(*)::int AS count FROM "Startup" s WHERE ${LIVE} GROUP BY 1`;
      return sortStages((rows as any[]).map((r) => ({ name: r.name, count: Number(r.count) })));
    }),

    // The latest published story or news piece about each startup, newest first (sponsored posts left out).
    part('stories', [] as HubStory[], async () => {
      // The newest 200 pieces are enough to find four different startups; before, the latest piece of every
      // startup that ever had one was read and sorted just to keep four.
      const rows = await sql`
        SELECT a.title, a.slug AS "articleSlug", a.type::text AS "articleType", a."publishedAt", ${STARTUP_COLS}
        FROM "Article" a JOIN "Startup" s ON s.id = a."startupId"
        WHERE ${LIVE} AND a.status = 'PUBLISHED' AND a."deletedAt" IS NULL AND a."publishedAt" <= NOW()
          AND a.type::text IN ('STORY', 'FOUNDER_STORY', 'NEWS', 'STARTUP_UPDATE')
        ORDER BY a."publishedAt" DESC LIMIT 200`;
      const seen = new Set<string>();
      return (rows as any[])
        .map((r) => ({ title: r.title, href: articlePath(r.articleType, r.articleSlug), type: r.articleType, publishedAt: new Date(r.publishedAt).toISOString(), startup: toStartup(r) }))
        // Newest first already: keep each startup's first (latest) piece.
        .filter((x) => (seen.has(x.startup.slug) ? false : (seen.add(x.startup.slug), true)))
        .slice(0, 4);
    }),

    part('newest', [] as HubStartup[], async () => {
      const rows = await sql`
        SELECT ${STARTUP_COLS} FROM "Startup" s WHERE ${LIVE}
        ORDER BY COALESCE(s."approvedAt", s."createdAt") DESC LIMIT 6`;
      return (rows as any[]).map(toStartup);
    }),
  ]);

  return { ...totals, sectorList, sectors: sectorRows, rounds, hiring, cities, stages, stories, newest };
}
