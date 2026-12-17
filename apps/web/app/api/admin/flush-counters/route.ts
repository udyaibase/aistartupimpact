import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { flushCounters } from '@/lib/counters/buffer';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Every 5 minutes: save the views, clicks and page views counted in Redis since the last run (lib/counters/buffer.ts).
 *
 * A run with nothing to save touches only Redis, and is written to the job log just once an hour (enough for the
 * "is it still running?" check). So on a quiet night this job does not wake the database every five minutes.
 * A run that saved something, or failed, is always logged.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  let response: Response;
  let worked = true;
  try {
    const result = await flushCounters();
    worked = result.counters > 0 || result.pageViews > 0;
    response = NextResponse.json({ success: true, ...result });
  } catch (err) {
    // The counts are still in Redis; the next run saves them.
    console.error('[flush-counters]', err instanceof Error ? err.message : err);
    response = NextResponse.json({ error: 'Saving counters failed; they stay queued for the next run' }, { status: 500 });
  }
  const hourlyNote = new Date().getUTCMinutes() < 5;
  if (!worked && !hourlyNote) return response;
  return trackCronRoute('flush-counters', async () => response, { checks: false });
}
