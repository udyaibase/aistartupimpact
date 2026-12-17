import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { nextAfterEventWork, runAutoFollowUps } from '@/lib/events/follow-ups';
import { runScheduledCertificates } from '@/lib/events/certificates';
import { jobResting, restJob } from '@/lib/ops/job-rest';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

/**
 * Every 15 minutes: issue certificates hosts scheduled for when their event ends, then send follow-ups set to go out
 * automatically 2 hours after the end (certificates first, so the thank-you email can link to them).
 *
 * While no event needs either, calls skip the database until the next one comes due (lib/ops/job-rest.ts). A host
 * changing the certificate or follow-up settings ends the rest.
 */
export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (await jobResting('event-follow-ups')) return NextResponse.json({ success: true, resting: true });
  return trackCronRoute('event-follow-ups', async () => {
    const certificates = await runScheduledCertificates();
    const followUps = await runAutoFollowUps();
    const work = await nextAfterEventWork();
    const restingUntil = work.busy ? null : await restJob('event-follow-ups', work.next);
    return NextResponse.json({ success: true, certificates, ...followUps, restingUntil });
  }, { checks: false });
}
