import { NextRequest, NextResponse } from 'next/server';
import { trackCronRoute } from '@/lib/ops/cron';
import { nextFastApprovalAt, runFastApproval } from '@/lib/listings/fast-approval';
import { jobResting, restJob } from '@/lib/ops/job-rest';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Scheduled job: schedules and publishes fast approvals of startups and AI tools (see lib/listings/fast-approval).
 * After a run that had nothing to do, calls skip the database until the next approval is due (lib/ops/job-rest.ts).
 * A new first look on a submission, or a change to the fast approval settings, ends the rest.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (await jobResting('fast-approval')) return NextResponse.json({ success: true, resting: true });
  return trackCronRoute('fast-approval', async () => {
    try {
      const run = await runFastApproval();
      const idle = !run.enabled || (!run.checked && !run.scheduled && !run.published && !run.dropped && !run.capReached);
      const restingUntil = idle ? await restJob('fast-approval', run.enabled ? await nextFastApprovalAt() : null) : null;
      return NextResponse.json({ success: true, ...run, restingUntil });
    } catch (err) {
      console.error('[fast-approval]', err instanceof Error ? err.message : err);
      return NextResponse.json({ error: 'Failed' }, { status: 500 });
    }
  }, { checks: false });
}
