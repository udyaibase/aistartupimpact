import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { nextScheduledArticleAt, publishScheduledArticles } from '@/lib/articles/schedule';
import { jobResting, restJob } from '@/lib/ops/job-rest';

export const dynamic = 'force-dynamic';

/**
 * Every 10 minutes: scheduled articles go live. While no article is due the call reads one Redis note and returns
 * without touching the database (lib/ops/job-rest.ts); scheduling an article in the admin ends the rest.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (await jobResting('publish-scheduled')) return NextResponse.json({ success: true, resting: true });
  return trackCronRoute('publish-scheduled', async () => {
    try {
      const result = await publishScheduledArticles();
      const restingUntil = await restJob('publish-scheduled', await nextScheduledArticleAt());
      return NextResponse.json({ success: true, ...result, restingUntil });
    } catch (err) {
      console.error('[publish-scheduled]', err);
      return NextResponse.json({ error: 'Failed' }, { status: 500 });
    }
  }, { checks: false });
}
