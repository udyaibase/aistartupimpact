import { sql, getToolLaunchesDirect, getArticlesDirect } from '@/lib/db';
import { cached } from '@/lib/cache';
import { eventCity } from '@/lib/events/public-place';
import { loadFundingRounds } from '@/lib/funding/rounds';
import { inrPaiseOf } from '@/lib/funding/insights';
import { CITY_DATABASE, standardizeCityName } from '@udyaibase/utils/src/cities';
import { hubCity } from '@/lib/home-hubs';

/**
 * Everything the home page shows that comes from the database, in one cached bundle. Every number on the page is
 * counted here: nothing is typed in by hand. Each part fails on its own (an empty list or a zero), so one slow or
 * broken query hides its section instead of taking the page down.
 */

export type HomeJob = {
  id: string; slug: string; title: string; companyName: string; logoUrl: string | null;
  workType: string; employmentType: string; city: string | null; location: string | null;
  experienceMin: number | null; salaryMin: number | null; salaryMax: number | null; salaryCurrency: string | null;
  salaryPeriod: string | null; showSalary: boolean; isFeatured: boolean; publishedAt: string | null;
};
export type HomeEvent = {
  id: string; slug: string; title: string; category: string; format: string; startAt: string; timezone: string | null;
  venueName: string | null; city: string; coverImageUrl: string | null; capacity: number | null; registrationCount: number;
  /** Cheapest ticket in paise; 0 is free; null when the event has no tickets set up (registration is elsewhere). */
  minPrice: number | null;
};
export type HomeTool = {
  id: string; slug: string; name: string; tagline: string; logoUrl: string | null; avgRating: number; reviewCount: number;
  pricingModel: string; categoryName: string | null; sponsored: boolean; upvoteCount: number;
};
export type HomeToolCategory = { name: string; slug: string; count: number };
export type HomeStartup = { name: string; slug: string; logoUrl: string | null; stage: string; city: string | null; category: string | null; openJobs: number };
export type HomeRound = { startupName: string; startupSlug: string; roundType: string; paise: number; announcedAt: string; slug: string | null };
export type HomeCity = {
  name: string; x: number; y: number; jobs: number; startups: number; fundingPaise: number;
  /** Nearby places counted under this city on the map (see lib/home-hubs.ts), busiest first. */
  includes?: string[];
};
/** A real startup shown in the founder tools block as the example of a startup page. All of it is already public on its profile. */
export type HomeSpotlight = { name: string; slug: string; logoUrl: string | null; category: string | null; city: string | null; stage: string;
  impactScore: number; isVerified: boolean; openJobs: number; followers: number; lastRound: { label: string; paise: number } | null };
export type HomeStory = { slug: string; title: string; excerpt: string | null; image: string | null; kicker: string; readTimeMinutes: number | null; type: string };

export type HomeData = {
  stats: { tools: number; startups: number; openJobs: number; jobsWithPay: number; raisedThisYearPaise: number; roundsThisYear: number; year: number; upcomingEvents: number };
  jobs: HomeJob[];
  events: HomeEvent[];
  tools: HomeTool[];
  toolCategories: HomeToolCategory[];
  launches: { window: 'week' | 'month'; tools: HomeTool[] };
  startups: HomeStartup[];
  latestRound: HomeRound | null;
  /** Money raised in each of the last eight months (oldest first), from recorded rounds of India-based startups. */
  fundingMonths: { label: string; paise: number }[];
  cities: HomeCity[];
  stories: HomeStory[];
  spotlight: HomeSpotlight | null;
};

const EMPTY: HomeData = {
  stats: { tools: 0, startups: 0, openJobs: 0, jobsWithPay: 0, raisedThisYearPaise: 0, roundsThisYear: 0, year: new Date().getFullYear(), upcomingEvents: 0 },
  jobs: [], events: [], tools: [], toolCategories: [], launches: { window: 'month', tools: [] }, startups: [],
  latestRound: null, fundingMonths: [], cities: [], stories: [], spotlight: null,
};

async function part<T>(label: string, fallback: T, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) { console.error(`home: ${label} failed`, e); return fallback; }
}

const OPEN_JOB = sql`jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL
  AND (jl."expiresAt" IS NULL OR jl."expiresAt" > NOW()) AND jl."showOnJobsPage" = true AND jl."isGeneral" = false`;

// The dot map of India (public/home/india-dots.svg) is a plain latitude/longitude grid, so a city's place on it is a
// straight-line fit. Returned as percentages of the map's width and height.
const INDIA_CITIES = new Map<string, { lat: number; lng: number }>();
for (const c of CITY_DATABASE) {
  if (c.country === 'India' && c.lat != null && c.lng != null) INDIA_CITIES.set(c.city.toLowerCase(), { lat: c.lat, lng: c.lng });
}
export function mapPosition(lat: number, lng: number): { x: number; y: number } {
  return { x: Math.round((3.262 * lng - 219.9) * 10) / 10, y: Math.round((120.7 - 3.178 * lat) * 10) / 10 };
}

const toTool = (t: any): HomeTool => ({
  id: t.id, slug: t.slug, name: t.name, tagline: t.tagline || '', logoUrl: t.logoUrl || null,
  avgRating: Number(t.avgRating) || 0, reviewCount: Number(t.reviewCount) || 0, pricingModel: t.pricingModel || '',
  categoryName: t.categoryName || null, sponsored: !!t.sponsored, upvoteCount: Number(t.upvoteCount) || 0,
});

async function load(): Promise<HomeData> {
  const now = new Date();
  const year = now.getFullYear();

  const [spot, counts, jobs, jobCities, events, tools, toolCategories, launches, startups, startupCities, rounds, stories] = await Promise.all([
    // The highest-scoring startup, as the live example of a startup page.
    part('spotlight', null as any, async () => ((await sql`
      SELECT s.id, s.name, s.slug, s."logoUrl", s.category, s."headquartersCity" AS city, s.stage::text AS stage, s."impactScore", s."isVerified",
             (SELECT COUNT(*)::int FROM "JobBoardListing" jl WHERE jl."startupId" = s.id AND ${OPEN_JOB}) AS "openJobs",
             (SELECT COUNT(*)::int FROM "StartupFollow" f WHERE f."startupId" = s.id) AS followers
      FROM "Startup" s
      WHERE s."isApproved" = true AND s."deletedAt" IS NULL
      ORDER BY s."isVerified" DESC, s."impactScore" DESC, s."createdAt" ASC
      LIMIT 1`) as any[])[0] ?? null),

    part('counts', { tools: 0, startups: 0, openJobs: 0, jobsWithPay: 0, upcomingEvents: 0 }, async () => {
      const rows = await sql`
        SELECT
          (SELECT COUNT(*)::int FROM "AiTool" WHERE status = 'APPROVED' AND "deletedAt" IS NULL) AS tools,
          (SELECT COUNT(*)::int FROM "Startup" WHERE "isApproved" = true AND "deletedAt" IS NULL) AS startups,
          (SELECT COUNT(*)::int FROM "JobBoardListing" jl WHERE ${OPEN_JOB}) AS "openJobs",
          (SELECT COUNT(*)::int FROM "JobBoardListing" jl WHERE ${OPEN_JOB} AND jl."showSalary" = true
             AND COALESCE(jl."salaryMax", jl."salaryMin", 0) > 0) AS "jobsWithPay",
          (SELECT COUNT(*)::int FROM "Event" WHERE status = 'PUBLISHED' AND "deletedAt" IS NULL AND "startAt" > NOW() AND visibility = 'PUBLIC') AS "upcomingEvents"`;
      const r: any = rows[0] ?? {};
      return { tools: Number(r.tools) || 0, startups: Number(r.startups) || 0, openJobs: Number(r.openJobs) || 0, jobsWithPay: Number(r.jobsWithPay) || 0, upcomingEvents: Number(r.upcomingEvents) || 0 };
    }),

    // Different companies first: each company's best job (featured, then newest) is taken before anyone's second
    // job. One company with many openings used to fill all six places.
    part('jobs', [] as HomeJob[], async () => (await sql`
      SELECT q.id, q.slug, q.title, q."workType", q."employmentType", q.city, q.location, q."experienceMin",
             q."salaryMin", q."salaryMax", q."salaryCurrency", q."salaryPeriod", q."showSalary", q."isFeatured",
             q."publishedAt"::text AS "publishedAt", q."companyName", q."logoUrl"
      FROM (
        SELECT jl.*, e."companyName", e."logoUrl",
               ROW_NUMBER() OVER (PARTITION BY jl."employerId" ORDER BY jl."isFeatured" DESC, jl."publishedAt" DESC NULLS LAST) AS "companyTurn"
        FROM "JobBoardListing" jl JOIN "JobBoardEmployer" e ON e.id = jl."employerId"
        WHERE ${OPEN_JOB}
      ) q
      ORDER BY q."companyTurn" ASC, q."isFeatured" DESC, q."publishedAt" DESC NULLS LAST
      LIMIT 6`) as HomeJob[]),

    part('jobCities', [] as { city: string; c: number }[], async () => (await sql`
      SELECT jl.city, COUNT(*)::int AS c FROM "JobBoardListing" jl
      WHERE ${OPEN_JOB} AND COALESCE(trim(jl.city), '') <> '' GROUP BY jl.city`) as { city: string; c: number }[]),

    part('events', [] as HomeEvent[], async () => {
      const rows = await sql`
        SELECT e.id, e.slug, e.title, e.category, e.format, e.timezone, e."venueName", e.address, e."coverImageUrl",
               e.capacity, e."registrationCount",
               to_char(e."startAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "startAt",
               (SELECT MIN(t."priceCents") FROM "EventTicketTier" t WHERE t."eventId" = e.id) AS "minPrice"
        FROM "Event" e
        WHERE e.status = 'PUBLISHED' AND e."deletedAt" IS NULL AND e."startAt" > NOW() AND e.visibility = 'PUBLIC'
        ORDER BY (e."featuredUntil" IS NOT NULL AND e."featuredUntil" > NOW()) DESC, e."startAt" ASC
        LIMIT 8`;
      // Only the city is public before someone registers: the street address never leaves the server.
      return (rows as any[]).map((e) => ({
        id: e.id, slug: e.slug, title: e.title, category: e.category, format: e.format, startAt: e.startAt, timezone: e.timezone,
        venueName: e.venueName || null, city: eventCity(e.address), coverImageUrl: e.coverImageUrl || null,
        capacity: e.capacity == null ? null : Number(e.capacity), registrationCount: Number(e.registrationCount) || 0,
        minPrice: e.minPrice == null ? null : Number(e.minPrice),
      }));
    }),

    // "Popular": paid placements first (marked Sponsored on the card), then the most upvoted and best reviewed.
    part('tools', [] as HomeTool[], async () => ((await sql`
      SELECT t.id, t.slug, t.name, t.tagline, t."logoUrl", t."avgRating", t."reviewCount", t."pricingModel", t."upvoteCount",
             c.name AS "categoryName", (t."listingTier" <> 'FREE') AS sponsored
      FROM "AiTool" t LEFT JOIN "ToolCategory" c ON c.id = t."categoryId"
      WHERE t.status = 'APPROVED' AND t."deletedAt" IS NULL
      ORDER BY (t."listingTier" <> 'FREE') DESC, t."upvoteCount" DESC, t."reviewCount" DESC, t."avgRating" DESC
      LIMIT 9`) as any[]).map(toTool)),

    part('toolCategories', [] as HomeToolCategory[], async () => ((await sql`
      SELECT c.name, c.slug, COUNT(t.id)::int AS count
      FROM "ToolCategory" c JOIN "AiTool" t ON t."categoryId" = c.id AND t.status = 'APPROVED' AND t."deletedAt" IS NULL
      WHERE c."isActive" = true
      GROUP BY c.name, c.slug ORDER BY count DESC, c.name ASC LIMIT 8`) as any[]).map((c) => ({ name: c.name, slug: c.slug, count: Number(c.count) }))),

    part('launches', { window: 'month' as const, tools: [] as HomeTool[] }, async () => {
      const l = await getToolLaunchesDirect(5);
      return { window: l.window, tools: l.tools.map(toTool) };
    }),

    // Newest approved startups, with how many jobs each has open right now.
    part('startups', [] as HomeStartup[], async () => ((await sql`
      SELECT s.name, s.slug, s."logoUrl", s.stage::text AS stage, s."headquartersCity" AS city, s.category,
             (SELECT COUNT(*)::int FROM "JobBoardListing" jl WHERE jl."startupId" = s.id AND ${OPEN_JOB}) AS "openJobs"
      FROM "Startup" s
      WHERE s."isApproved" = true AND s."deletedAt" IS NULL
      ORDER BY s."isVerified" DESC, COALESCE(s."approvedAt", s."createdAt") DESC
      LIMIT 3`) as any[]).map((s) => ({ ...s, openJobs: Number(s.openJobs) || 0 })) as HomeStartup[]),

    part('startupCities', [] as { city: string; c: number }[], async () => (await sql`
      SELECT s."headquartersCity" AS city, COUNT(*)::int AS c FROM "Startup" s
      WHERE s."isApproved" = true AND s."deletedAt" IS NULL AND COALESCE(trim(s."headquartersCity"), '') <> ''
      GROUP BY s."headquartersCity"`) as { city: string; c: number }[]),

    part('rounds', [] as Awaited<ReturnType<typeof loadFundingRounds>>, async () => (await loadFundingRounds()).filter((r) => r.inIndia)),

    part('stories', [] as HomeStory[], async () => {
      const rows: any[] = await getArticlesDirect({ types: ['STORY', 'FOUNDER_STORY'], limit: 6 });
      return rows.map((a) => ({
        slug: a.slug, title: a.title, excerpt: a.excerpt || null, image: a.thumbnailImage || a.coverImage || null,
        kicker: a.category?.name || (a.type === 'FOUNDER_STORY' ? 'Founder journey' : 'Story'),
        readTimeMinutes: a.readTimeMinutes ? Number(a.readTimeMinutes) : null, type: a.type,
      }));
    }),
  ]);

  // Funding, all from recorded rounds of startups based in India.
  const withMoney = rounds.map((r) => ({ r, paise: inrPaiseOf(r), at: new Date(r.announcedAt) })).filter((x) => x.paise > 0 && !Number.isNaN(x.at.getTime()));
  const raisedThisYearPaise = withMoney.filter((x) => x.at.getFullYear() === year).reduce((sum, x) => sum + x.paise, 0);
  const newest = withMoney[0];
  const latestRound: HomeRound | null = newest
    ? { startupName: newest.r.startupName, startupSlug: newest.r.startupSlug, roundType: newest.r.roundType, paise: newest.paise, announcedAt: newest.r.announcedAt, slug: newest.r.slug }
    : null;
  const roundsThisYear = rounds.filter((r) => new Date(r.announcedAt).getFullYear() === year).length;
  const spotRound = spot ? withMoney.find((x) => x.r.startupSlug === spot.slug) : undefined;
  const spotlight: HomeSpotlight | null = spot ? {
    name: spot.name, slug: spot.slug, logoUrl: spot.logoUrl || null, category: spot.category || null, city: spot.city || null, stage: spot.stage,
    impactScore: Number(spot.impactScore) || 0, isVerified: !!spot.isVerified, openJobs: Number(spot.openJobs) || 0, followers: Number(spot.followers) || 0,
    lastRound: spotRound ? { label: spotRound.r.roundType, paise: spotRound.paise } : null,
  } : null;
  const fundingMonths: { label: string; paise: number }[] = [];
  for (let i = 7; i >= 0; i--) {
    const d = new Date(year, now.getMonth() - i, 1);
    const paise = withMoney.filter((x) => x.at.getFullYear() === d.getFullYear() && x.at.getMonth() === d.getMonth()).reduce((s, x) => s + x.paise, 0);
    fundingMonths.push({ label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), paise });
  }

  // The map: one entry per well-known city. A smaller place is counted under its state's hub (lib/home-hubs.ts),
  // and the hub remembers which places it took in, so its card can say so.
  const byCity = new Map<string, HomeCity>();
  const nearby = new Map<string, Map<string, number>>();
  const cityOf = (raw: string | null, weight: number): HomeCity | null => {
    const own = raw ? standardizeCityName(raw.split(',')[0].trim()) : '';
    if (!own || !INDIA_CITIES.has(own.toLowerCase())) return null;
    const name = hubCity(own);
    const place = INDIA_CITIES.get(name.toLowerCase());
    if (!place) return null;
    let city = byCity.get(name);
    if (!city) { city = { name, ...mapPosition(place.lat, place.lng), jobs: 0, startups: 0, fundingPaise: 0 }; byCity.set(name, city); }
    if (own !== name) {
      const seen = nearby.get(name) ?? new Map<string, number>();
      seen.set(own, (seen.get(own) ?? 0) + weight);
      nearby.set(name, seen);
    }
    return city;
  };
  for (const row of jobCities) { const n = Number(row.c) || 0; const c = cityOf(row.city, n); if (c) c.jobs += n; }
  for (const row of startupCities) { const n = Number(row.c) || 0; const c = cityOf(row.city, n); if (c) c.startups += n; }
  const since = now.getTime() - 90 * 86400000;
  for (const x of withMoney) { if (x.at.getTime() >= since) { const c = cityOf(x.r.city, 1); if (c) c.fundingPaise += x.paise; } }
  for (const [name, seen] of nearby) {
    const city = byCity.get(name);
    if (city) city.includes = [...seen.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => n);
  }
  const cities = [...byCity.values()].filter((c) => c.x >= 2 && c.x <= 98 && c.y >= 2 && c.y <= 98);

  return {
    stats: { ...counts, raisedThisYearPaise, roundsThisYear, year },
    jobs, events, tools, toolCategories, launches, startups, latestRound,
    fundingMonths: fundingMonths.some((m) => m.paise > 0) ? fundingMonths : [],
    cities, stories, spotlight,
  };
}

export async function getHomeData(): Promise<HomeData> {
  try {
    return await cached('homepage:v6:data', { ttl: 300, staleTtl: 900 }, load);
  } catch (e) {
    console.error('getHomeData error:', e);
    return EMPTY;
  }
}
