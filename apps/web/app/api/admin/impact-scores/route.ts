import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { refreshImpactScores } from '@udyaibase/database/impact-score';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Daily: part of a startup's impact score moves with time (hiring, recent posts, followers), so every startup's
 * stored score is worked out again. Search orders by it. It used to be the last step of the daily clean-up job.
 */
export async function GET(request: NextRequest) {
  return trackCronRoute('impact-scores', async () => {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
      const results = { impactScoresChanged: 0, checked: 0 };
      const r = await refreshImpactScores(undefined, new Date());
      results.impactScoresChanged = r.changed;
      results.checked = r.checked;
      return NextResponse.json({ success: true, results });
    } catch (err) {
      console.error('[impact-scores]', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'Impact score refresh failed' }, { status: 500 });
    }
  });
}
