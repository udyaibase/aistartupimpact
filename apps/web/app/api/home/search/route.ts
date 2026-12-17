import { NextRequest, NextResponse } from 'next/server';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export type QuickHit = { title: string; sub: string | null; href: string; logoUrl: string | null };
export type QuickResults = { jobs: QuickHit[]; startups: QuickHit[]; tools: QuickHit[]; events: QuickHit[] };

const EMPTY: QuickResults = { jobs: [], startups: [], tools: [], events: [] };
const PER_GROUP = 3;

/** `%` and `_` typed by a visitor are plain characters, not wildcards. */
const likeSafe = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Quick results for the homepage search box, shown while someone types: a few public jobs, startups, AI tools and
 * events whose name contains the text. It only reads what the public lists already show, and it does not record
 * the search (the full search page does that once the visitor submits).
 */
export async function GET(request: NextRequest) {
  const { success: allowed, reset } = await checkRateLimit(apiRateLimit, `home-search:${getClientIdentifier(request)}`);
  if (!allowed) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 60);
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

  const body: QuickResults = {
    jobs: jobs.map((j) => ({ title: j.title, sub: [j.companyName, j.city].filter(Boolean).join(' · ') || null, href: `/jobs/${j.slug}`, logoUrl: j.logoUrl || null })),
    startups: startups.map((s) => ({ title: s.name, sub: s.city || null, href: `/startups/${s.slug}`, logoUrl: s.logoUrl || null })),
    tools: tools.map((t) => ({ title: t.name, sub: t.tagline || null, href: `/tools/${t.slug}`, logoUrl: t.logoUrl || null })),
    events: events.map((e) => ({ title: e.title, sub: e.day, href: `/events/${e.slug}`, logoUrl: null })),
  };
  return NextResponse.json(body, { headers: { 'Cache-Control': 'private, max-age=30' } });
}
