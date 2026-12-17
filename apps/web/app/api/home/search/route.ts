import { NextRequest, NextResponse } from 'next/server';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { sql } from '@/lib/db';
import { plainKeywordGroups, understandStartupQuery, understandToolQuery } from '@/lib/search/understand';
import { parseToolSearch, searchToolsDirectory } from '@/lib/tools/server-search';
import { parseDirectoryQuery, searchDirectory } from '@/lib/startups/directory';

export const dynamic = 'force-dynamic';

export type QuickHit = { title: string; sub: string | null; href: string; logoUrl: string | null };
export type QuickResults = {
  jobs: QuickHit[]; startups: QuickHit[]; tools: QuickHit[]; events: QuickHit[];
  /** What was read out of a typed sentence ("Free", "Bengaluru", "Seed"), shown back to the visitor. */
  understood?: string[];
};

const EMPTY: QuickResults = { jobs: [], startups: [], tools: [], events: [] };
const PER_GROUP = 3;

/** `%` and `_` typed by a visitor are plain characters, not wildcards. */
const likeSafe = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Words that say what kind of thing is wanted, not what it is about ("ml engineer jobs in pune"). */
const KIND_WORDS = new Set(['job', 'jobs', 'role', 'roles', 'opening', 'openings', 'hiring', 'work', 'internship', 'internships', 'event', 'events', 'india', 'indian']);

/** The topic words of a sentence as "contains" patterns, for the lists that have no sentence reader of their own. */
function topicPatterns(q: string): string[] {
  const words = plainKeywordGroups(q).map((g) => g[0]).filter((w) => w && w.length >= 2 && !KIND_WORDS.has(w));
  return [...new Set(words)].slice(0, 6).map((w) => `%${likeSafe(w)}%`);
}

/** Adds `more` after `first`, without repeats, up to the size of one group. */
function fill(first: QuickHit[], more: QuickHit[]): QuickHit[] {
  const seen = new Set(first.map((h) => h.href));
  return [...first, ...more.filter((h) => !seen.has(h.href))].slice(0, PER_GROUP);
}

/**
 * Quick results for the homepage search box, shown while someone types. A name still finds its job, startup, tool
 * or event first. A sentence ("free tool to write blog posts", "funded fintech startups in Bengaluru") is read for
 * its meaning: tools are matched on name, tagline, category and tags; startups on sector, stage, city and funding;
 * jobs and events on the topic words. No AI service is called. It only reads what the public lists already show,
 * and it does not record the search (the full search page does that once the visitor submits).
 */
export async function GET(request: NextRequest) {
  const { success: allowed, reset } = await checkRateLimit(apiRateLimit, `home-search:${getClientIdentifier(request)}`);
  if (!allowed) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 120);
  if (q.length < 2) return NextResponse.json(EMPTY);
  const contains = `%${likeSafe(q)}%`;
  const starts = `${likeSafe(q)}%`;

  const part = <T,>(fn: () => Promise<T[]>) => fn().catch((err) => { console.error('home search part failed:', err); return [] as T[]; });

  const [jobs, startups, tools, events] = await Promise.all([
    part(async () => (await sql`
      SELECT jl.title, jl.slug, jl.city, e."companyName", e."logoUrl"
      FROM "JobBoardListing" jl JOIN "JobBoardEmployer" e ON e.id = jl."employerId"
      WHERE jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL
        AND (jl."expiresAt" IS NULL OR jl."expiresAt" > NOW()) AND jl."showOnJobsPage" = true AND jl."isGeneral" = false
        -- Each half can use its own "contains" index (a plain OR across the two tables could use neither).
        AND (jl.title ILIKE ${contains} OR jl."employerId" IN (SELECT c.id FROM "JobBoardEmployer" c WHERE c."companyName" ILIKE ${contains}))
      ORDER BY (jl.title ILIKE ${starts}) DESC, jl."publishedAt" DESC NULLS LAST
      LIMIT ${PER_GROUP}`) as { title: string; slug: string; city: string | null; companyName: string; logoUrl: string | null }[]),
    part(async () => (await sql`
      SELECT s.name, s.slug, s."logoUrl", s."headquartersCity" AS city
      FROM "Startup" s
      WHERE s."isApproved" = true AND s."deletedAt" IS NULL AND s.name ILIKE ${contains}
      ORDER BY (s.name ILIKE ${starts}) DESC, s."impactScore" DESC NULLS LAST
      LIMIT ${PER_GROUP}`) as { name: string; slug: string; logoUrl: string | null; city: string | null }[]),
    part(async () => (await sql`
      SELECT t.name, t.slug, t.tagline, t."logoUrl"
      FROM "AiTool" t
      WHERE t.status = 'APPROVED' AND t."deletedAt" IS NULL AND (t.name ILIKE ${contains} OR t.tagline ILIKE ${contains})
      ORDER BY (t.name ILIKE ${starts}) DESC, t."upvoteCount" DESC NULLS LAST
      LIMIT ${PER_GROUP}`) as { name: string; slug: string; tagline: string | null; logoUrl: string | null }[]),
    part(async () => (await sql`
      SELECT e.title, e.slug, to_char(e."startAt" AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') AS day
      FROM "Event" e
      WHERE e.status = 'PUBLISHED' AND e."deletedAt" IS NULL AND e."startAt" > NOW() AND e.visibility = 'PUBLIC'
        AND e.title ILIKE ${contains}
      ORDER BY e."startAt" ASC
      LIMIT ${PER_GROUP}`) as { title: string; slug: string; day: string }[]),
  ]);

  const jobHit = (j: { title: string; slug: string; city: string | null; companyName: string; logoUrl: string | null }): QuickHit =>
    ({ title: j.title, sub: [j.companyName, j.city].filter(Boolean).join(' · ') || null, href: `/jobs/${j.slug}`, logoUrl: j.logoUrl || null });
  const eventHit = (e: { title: string; slug: string; day: string }): QuickHit => ({ title: e.title, sub: e.day, href: `/events/${e.slug}`, logoUrl: null });

  const byName: QuickResults = {
    jobs: jobs.map(jobHit),
    startups: startups.map((s) => ({ title: s.name, sub: s.city || null, href: `/startups/${s.slug}`, logoUrl: s.logoUrl || null })),
    tools: tools.map((t) => ({ title: t.name, sub: t.tagline || null, href: `/tools/${t.slug}`, logoUrl: t.logoUrl || null })),
    events: events.map(eventHit),
  };

  // ── By meaning. Each list is asked only when its names left room, so typing a name costs what it did before. ──
  const patterns = topicPatterns(q);
  const sentence = q.split(/\s+/).length >= 2;
  // One stray word is not a match: with three or more topic words, at least half must be there. ("free tool to
  // write blog posts" used to bring up a job at a company with "free" in its name.)
  const need = patterns.length >= 3 ? Math.ceil(patterns.length / 2) : 1;
  const toolRead = understandToolQuery(q);
  const startupRead = understandStartupQuery(q);

  const [smartTools, smartStartups, smartJobs, smartEvents] = await Promise.all([
    // Tools: the same search as the AI tools page (name, tagline, category and tags), from this server's own index.
    byName.tools.length < PER_GROUP ? part(async () => {
      const found = await searchToolsDirectory(parseToolSearch((k) => (k === 'q' ? q : k === 'pageSize' ? String(PER_GROUP) : null)));
      return found.tools.map((t): QuickHit => ({ title: t.name, sub: t.tagline || null, href: `/tools/${t.slug}`, logoUrl: t.logoUrl || null }));
    }) : [],
    // Startups: the same search as the AI startups page (sector, stage, city, funding and plain words).
    sentence && byName.startups.length < PER_GROUP ? part(async () => {
      const found = await searchDirectory(parseDirectoryQuery((k) => (k === 'q' ? q.slice(0, 100) : k === 'limit' ? String(PER_GROUP) : null)));
      return found.startups.map((s: { name: string; slug: string; logoUrl: string | null; headquartersCity: string | null }): QuickHit =>
        ({ title: s.name, sub: s.headquartersCity || null, href: `/startups/${s.slug}`, logoUrl: s.logoUrl || null }));
    }) : [],
    // Jobs: the topic words against the title, the company and the city. The job matching the most words comes first.
    sentence && patterns.length > 0 && byName.jobs.length < PER_GROUP ? part(async () => ((await sql`
      SELECT q.title, q.slug, q.city, q."companyName", q."logoUrl" FROM (
        SELECT jl.title, jl.slug, jl.city, e."companyName", e."logoUrl", jl."publishedAt",
               (SELECT count(*) FROM unnest(${patterns}::text[]) p WHERE jl.title ILIKE p OR e."companyName" ILIKE p OR jl.city ILIKE p) AS hits
        FROM "JobBoardListing" jl JOIN "JobBoardEmployer" e ON e.id = jl."employerId"
        WHERE jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL
          AND (jl."expiresAt" IS NULL OR jl."expiresAt" > NOW()) AND jl."showOnJobsPage" = true AND jl."isGeneral" = false
      ) q
      WHERE q.hits >= ${need}
      ORDER BY q.hits DESC, q."publishedAt" DESC NULLS LAST
      LIMIT ${PER_GROUP}`) as Parameters<typeof jobHit>[0][]).map(jobHit)) : [],
    // Events: the topic words against the title and the kind of event. Not the address: that stays private
    // until someone registers, and a search must not be a way to probe it.
    sentence && patterns.length > 0 && byName.events.length < PER_GROUP ? part(async () => ((await sql`
      SELECT q.title, q.slug, q.day FROM (
        SELECT e.title, e.slug, e."startAt", to_char(e."startAt" AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') AS day,
               (SELECT count(*) FROM unnest(${patterns}::text[]) p WHERE e.title ILIKE p OR replace(e.category::text, '_', ' ') ILIKE p) AS hits
        FROM "Event" e
        WHERE e.status = 'PUBLISHED' AND e."deletedAt" IS NULL AND e."startAt" > NOW() AND e.visibility = 'PUBLIC'
      ) q
      WHERE q.hits >= ${need}
      ORDER BY q.hits DESC, q."startAt" ASC
      LIMIT ${PER_GROUP}`) as Parameters<typeof eventHit>[0][]).map(eventHit)) : [],
  ]);

  const body: QuickResults = {
    jobs: fill(byName.jobs, smartJobs),
    startups: fill(byName.startups, smartStartups),
    tools: fill(byName.tools, smartTools),
    events: fill(byName.events, smartEvents),
  };
  // What the sentence was read as, said back so the visitor sees why these came up. Only for the lists that answered.
  const understood = [
    ...(body.tools.length ? toolRead.chips.map((c) => c.label) : []),
    ...(body.startups.length ? startupRead.chips.map((c) => c.label) : []),
  ];
  if (sentence && understood.length) body.understood = [...new Set(understood)].slice(0, 5);
  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, max-age=30' } });
}
