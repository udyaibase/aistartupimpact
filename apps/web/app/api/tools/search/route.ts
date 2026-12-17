import { NextRequest, NextResponse } from 'next/server';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { allToolTagGroups, parseToolSearch, searchToolsDirectory } from '@/lib/tools/server-search';

export const dynamic = 'force-dynamic';

/**
 * One page of the AI tools list for a search and filters: ?q, category, sub, pricing, tags (ids, comma separated),
 * trial=1, sort, page, pageSize. `?groups=1` returns every filter tag instead (for the full filters panel).
 * The search text is used to find tools and is not stored.
 */
export async function GET(request: NextRequest) {
  const { success, reset } = await checkRateLimit(apiRateLimit, `tools-search:${getClientIdentifier(request)}`);
  if (!success) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const sp = request.nextUrl.searchParams;
  try {
    if (sp.get('groups') === '1') {
      return NextResponse.json({ tagGroups: await allToolTagGroups() }, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
    }
    const result = await searchToolsDirectory(parseToolSearch((k) => sp.get(k)));
    // The same search by many people is answered from the edge for a minute.
    return NextResponse.json(result, { headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' } });
  } catch (e) {
    console.error('tools search error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
