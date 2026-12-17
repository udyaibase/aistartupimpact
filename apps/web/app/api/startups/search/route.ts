import { NextRequest, NextResponse } from 'next/server';
import { parseDirectoryQuery, searchDirectory } from '@/lib/startups/directory';
import { cached, searchKey } from '@/lib/cache';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  // Every different search runs the directory query and stores a cache entry: a loop of random words must not be free.
  const { success, reset } = await checkRateLimit(apiRateLimit, `startups-search:${getClientIdentifier(req)}`);
  if (!success) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const query = parseDirectoryQuery((key) => req.nextUrl.searchParams.get(key));

  try {
    // The same search by many people (a popular word, the first page of a filter) is worked out once a minute.
    const { startups, total, counts, understood, funding, facets } = await cached(searchKey('startups:search', query), { ttl: 60, staleTtl: 120 }, () => searchDirectory(query));
    return NextResponse.json(
      {
        startups,
        page: query.page,
        understood,
        funding,
        // Totals are only computed for page 1; later pages keep the ones the client already has.
        ...(total != null && { total, pages: Math.ceil(total / query.limit), counts }),
        ...(facets && { facets }),
      },
      { headers: { 'Cache-Control': 'public, s-maxage=15, stale-while-revalidate=30' } },
    );
  } catch (e) {
    console.error('startup search error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
