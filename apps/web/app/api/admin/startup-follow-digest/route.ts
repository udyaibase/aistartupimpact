import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { runFollowDigest } from '@/lib/startups/follow-digest';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/** Thursday 10:00 IST (04:30 UTC): the weekly email to people who follow startups. Only people with news get one. */
export async function GET(request: NextRequest) {
  return trackCronRoute('startup-follow-digest', async () => {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ success: true, results: await runFollowDigest(new Date()) });
  });
}
