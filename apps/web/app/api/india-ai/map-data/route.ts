import { NextRequest, NextResponse } from 'next/server';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { getMapData } from '@/lib/india-ai/map-data';

export const dynamic = 'force-dynamic';

/**
 * The India AI map's data, for the map sheet on the home page. The home page does not carry it: it is fetched only
 * when a visitor opens the map. It is the same public data the India AI page already shows (cities, listed startups,
 * job and event counts, funding rounds), read from the same five-minute cache.
 */
export async function GET(request: NextRequest) {
  const { success: allowed, reset } = await checkRateLimit(apiRateLimit, `india-map:${getClientIdentifier(request)}`);
  if (!allowed) return NextResponse.json({ error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const data = await getMapData();
  // An empty map is what a failed read looks like: say so, so the sheet offers "try again" and nothing caches it.
  if (data.cities.length === 0) return NextResponse.json({ error: 'The map is not available right now.' }, { status: 503 });
  return NextResponse.json(data, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300, stale-while-revalidate=600' } });
}
