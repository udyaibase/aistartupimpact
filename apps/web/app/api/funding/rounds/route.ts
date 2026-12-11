import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIdentifier, apiRateLimit } from '@/lib/rate-limit';
import { getFundingRounds } from '@/lib/funding/rounds';

export const dynamic = 'force-dynamic';

/**
 * Every round, with only the fields the /funding dashboard uses. The dashboard fetches this after the page has
 * shown, so the page itself carries only the latest rounds. Cached at the edge like the page (5 minutes).
 */
export async function GET(req: NextRequest) {
  const { success } = await checkRateLimit(apiRateLimit, getClientIdentifier(req));
  if (!success) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });

  try {
    const rounds = (await getFundingRounds()).map((r) => ({
      id: r.id,
      slug: r.slug,
      roundType: r.roundType,
      amountInr: r.amountInr,
      amountUsd: r.amountUsd,
      announcedAt: r.announcedAt,
      leadInvestors: r.leadInvestors,
      allInvestors: r.allInvestors,
      startupName: r.startupName,
      startupSlug: r.startupSlug,
      headquartersCity: r.headquartersCity,
      startupCategory: r.startupCategory,
      startupLogoUrl: r.startupLogoUrl,
      inIndia: r.inIndia,
    }));
    return NextResponse.json({ rounds }, {
      headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
    });
  } catch (e) {
    console.error('funding rounds API error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not load funding rounds.' }, { status: 500 });
  }
}
