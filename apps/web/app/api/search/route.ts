import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { dailyPseudonym } from '@/lib/privacy/pseudonym';
import { clientIp } from '@/lib/client-ip';
import { sql } from '@/lib/db';
import { toPrefixTsQuery } from '@/lib/search/ts-query';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
// Normalize search query for analytics
function normalizeQuery(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

// Generate session ID from request
function getSessionId(request: NextRequest): string {
  // An anonymous stand-in that changes daily. It used to be the IP address and browser, only base64-encoded, which
  // anyone could decode.
  return dailyPseudonym(`${clientIp(request)}-${request.headers.get('user-agent') || 'unknown'}`);
}

export async function GET(request: NextRequest) {
  // Each search runs several full-text queries: limit how often one visitor can ask.
  const { success: allowed, reset } = await checkRateLimit(apiRateLimit, `search:${getClientIdentifier(request)}`);
  if (!allowed) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  try {
    const searchParams = request.nextUrl.searchParams;
    const query = searchParams.get('q');
    const type = searchParams.get('type'); // 'all', 'articles', 'tools', 'startups'
    // Bounded: ?limit=100000 used to ask every content type for that many rows.
    const page = Math.min(50, Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10) || 20));
    const offset = (page - 1) * limit;

    if (!query || query.trim().length < 2) {
      return NextResponse.json({ 
        results: [], 
        total: 0,
        page,
        limit,
        hasMore: false
      });
    }

    const searchTerm = query.trim().slice(0, 200);
    const normalizedQuery = normalizeQuery(searchTerm);
    const sessionId = getSessionId(request);

    // Convert search term to tsquery format (handle multi-word searches)
    const tsQuery = toPrefixTsQuery(searchTerm);
    if (!tsQuery) return NextResponse.json({ results: [], total: 0, page, limit, hasMore: false });

    // Parallel search across all content types with full-text search and ranking
    const searchPromises: Promise<any>[] = [];

    // Search Articles (if type is 'all' or 'articles')
    if (!type || type === 'all' || type === 'articles') {
      searchPromises.push(
        sql`
          SELECT 
            id,
            title,
            slug,
            excerpt,
            type,
            "coverImage",
            "publishedAt",
            "readTimeMinutes",
            (SELECT name FROM "Category" WHERE id = "Article"."categoryId") as category,
            ts_rank("searchVector", to_tsquery('english', ${tsQuery})) as rank,
            'article' as result_type
          FROM "Article"
          WHERE 
            status = 'PUBLISHED' AND "deletedAt" IS NULL
            AND "searchVector" @@ to_tsquery('english', ${tsQuery})
          ORDER BY rank DESC, "publishedAt" DESC
          LIMIT ${type === 'articles' ? limit : 10}
          OFFSET ${type === 'articles' ? offset : 0}
        `.catch(() => [])
      );
    } else {
      searchPromises.push(Promise.resolve([]));
    }

    // Search Tools (if type is 'all' or 'tools')
    if (!type || type === 'all' || type === 'tools') {
      searchPromises.push(
        sql`
          SELECT 
            id,
            name as title,
            slug,
            tagline as excerpt,
            "logoUrl",
            "pricingModel",
            "avgRating",
            "reviewCount",
            (SELECT name FROM "ToolCategory" WHERE id = "AiTool"."categoryId") as category,
            ts_rank("searchVector", to_tsquery('english', ${tsQuery})) as rank,
            'tool' as result_type
          FROM "AiTool"
          WHERE 
            status IN ('APPROVED', 'FEATURED') AND "deletedAt" IS NULL
            AND "searchVector" @@ to_tsquery('english', ${tsQuery})
          ORDER BY rank DESC, "avgRating" DESC, "reviewCount" DESC
          LIMIT ${type === 'tools' ? limit : 10}
          OFFSET ${type === 'tools' ? offset : 0}
        `.catch(() => [])
      );
    } else {
      searchPromises.push(Promise.resolve([]));
    }

    // Search Startups (if type is 'all' or 'startups')
    if (!type || type === 'all' || type === 'startups') {
      searchPromises.push(
        sql`
          SELECT 
            id,
            name as title,
            slug,
            tagline as excerpt,
            "logoUrl",
            stage,
            "totalFundingInr",
            "impactScore",
            ts_rank("searchVector", to_tsquery('english', ${tsQuery})) as rank,
            'startup' as result_type
          FROM "Startup"
          WHERE 
            "isApproved" = true AND "deletedAt" IS NULL
            AND "searchVector" @@ to_tsquery('english', ${tsQuery})
          ORDER BY rank DESC, "impactScore" DESC
          LIMIT ${type === 'startups' ? limit : 10}
          OFFSET ${type === 'startups' ? offset : 0}
        `.catch(() => [])
      );
    } else {
      searchPromises.push(Promise.resolve([]));
    }

    // Jobs and events. The search box on the home page suggests these too, and "See all results" lands here: without
    // them, a word that matched three jobs there showed "No results found" on this page.
    const contains = `%${searchTerm.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const starts = contains.slice(1);
    if (!type || type === 'all' || type === 'jobs') {
      searchPromises.push(
        sql`
          SELECT jl.id, jl.title, jl.slug, e."logoUrl",
                 concat_ws(' · ', e."companyName", NULLIF(jl.city, '')) AS excerpt,
                 jl."publishedAt",
                 (CASE WHEN jl.title ILIKE ${starts} THEN 0.6 ELSE 0.4 END)::float AS rank,
                 'job' AS result_type
          FROM "JobBoardListing" jl JOIN "JobBoardEmployer" e ON e.id = jl."employerId"
          WHERE jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL
            AND (jl."expiresAt" IS NULL OR jl."expiresAt" > NOW()) AND jl."showOnJobsPage" = true AND jl."isGeneral" = false
            AND (jl.title ILIKE ${contains} OR jl."employerId" IN (SELECT c.id FROM "JobBoardEmployer" c WHERE c."companyName" ILIKE ${contains}))
          ORDER BY rank DESC, jl."publishedAt" DESC NULLS LAST
          LIMIT ${type === 'jobs' ? limit : 10}
          OFFSET ${type === 'jobs' ? offset : 0}
        `.catch(() => [])
      );
    } else {
      searchPromises.push(Promise.resolve([]));
    }
    if (!type || type === 'all' || type === 'events') {
      searchPromises.push(
        sql`
          SELECT ev.id, ev.title, ev.slug, ev."coverImageUrl" AS "coverImage",
                 to_char(ev."startAt" AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') AS excerpt,
                 (CASE WHEN ev.title ILIKE ${starts} THEN 0.6 ELSE 0.4 END)::float AS rank,
                 'event' AS result_type
          FROM "Event" ev
          WHERE ev.status = 'PUBLISHED' AND ev."deletedAt" IS NULL AND ev."endAt" > NOW() AND ev.visibility = 'PUBLIC'
            AND ev.title ILIKE ${contains}
          ORDER BY rank DESC, ev."startAt" ASC
          LIMIT ${type === 'events' ? limit : 10}
          OFFSET ${type === 'events' ? offset : 0}
        `.catch(() => [])
      );
    } else {
      searchPromises.push(Promise.resolve([]));
    }

    const [articles, tools, startups, jobs, events] = await Promise.all(searchPromises);

    // Combine and sort results by relevance rank
    let results: any[] = [];
    
    if (type && type !== 'all') {
      // Single type search - return as is
      results = type === 'articles' ? articles : type === 'tools' ? tools : type === 'jobs' ? jobs : type === 'events' ? events : startups;
    } else {
      // Combined search - merge and sort by rank
      results = [...articles, ...tools, ...startups, ...jobs, ...events]
        .sort((a, b) => parseFloat(b.rank) - parseFloat(a.rank))
        .slice(0, limit);
    }

    // Format results
    const formattedResults = results.map((item: any) => ({
      id: item.id,
      type: item.result_type,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt,
      category: item.category,
      logoUrl: item.logoUrl || item.coverImage,
      coverImage: item.coverImage,
      publishedAt: item.publishedAt,
      readTimeMinutes: item.readTimeMinutes,
      pricingModel: item.pricingModel,
      avgRating: item.avgRating,
      reviewCount: item.reviewCount,
      stage: item.stage,
      totalFundingInr: item.totalFundingInr,
      impactScore: item.impactScore,
      rank: parseFloat(item.rank),
    }));

    const total = formattedResults.length;

    // Log search query for analytics (async, don't wait)
    sql`
      INSERT INTO "SearchQuery" (
        id,
        query, 
        "normalizedQuery", 
        "resultsCount", 
        "sessionId",
        "ipAddress",
        "userAgent"
      )
      VALUES (
        ${randomUUID()},
        ${searchTerm},
        ${normalizedQuery},
        ${total},
        ${sessionId},
        ${dailyPseudonym(clientIp(request))},
        ${null}
      )
    `.catch(err => console.error('Failed to log search query:', err));

    return NextResponse.json({
      results: formattedResults,
      total,
      page,
      limit,
      hasMore: total >= limit,
      query: searchTerm,
    });

  } catch (error) {
    console.error('Search API error:', error);
    return NextResponse.json(
      { 
        results: [], 
        total: 0,
        error: 'Search failed',
        message: error instanceof Error ? error.message : 'Unknown error'
      }, 
      { status: 500 }
    );
  }
}

// Track search result clicks
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { query, resultId, resultType } = body;

    if (!query || !resultId || !resultType) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const normalizedQuery = normalizeQuery(query);
    const sessionId = getSessionId(request);

    // Update search query with clicked result
    await sql`
      INSERT INTO "SearchQuery" (
        id,
        query,
        "normalizedQuery",
        "resultsCount",
        "clickedResultId",
        "clickedResultType",
        "sessionId",
        "ipAddress",
        "userAgent"
      )
      VALUES (
        ${randomUUID()},
        ${query},
        ${normalizedQuery},
        1,
        ${resultId},
        ${resultType},
        ${sessionId},
        ${dailyPseudonym(clientIp(request))},
        ${null}
      )
    `;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Search click tracking error:', error);
    return NextResponse.json({ error: 'Failed to track click' }, { status: 500 });
  }
}
