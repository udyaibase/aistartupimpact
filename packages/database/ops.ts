import { prisma } from './index';

/**
 * Monitoring queries shared by the web app (alerts) and the admin app (Monitoring page),
 * so both always show the same numbers.
 */

/** Scheduled jobs (apps/web/vercel.json) and how long after the last successful run they count as missed. */
export const CRON_JOBS: Record<string, { label: string; maxGapHours: number }> = {
  'data-retention': { label: 'Data retention and plan maintenance (daily)', maxGapHours: 26 },
  'impact-scores': { label: 'Startup impact scores worked out again (daily)', maxGapHours: 26 },
  'founder-engagement': { label: 'Founder tips and reports (daily)', maxGapHours: 26 },
  'daily-digest': { label: 'Admin daily digest (daily)', maxGapHours: 26 },
  'india-ai-stats': { label: 'India AI stats refresh (every 6 hours)', maxGapHours: 8 },
  // Logged at least once an hour (a run with nothing to save is not logged every time), so allow two.
  'flush-counters': { label: 'Save view counts and page views from Redis (every 5 minutes)', maxGapHours: 2 },
  'publish-scheduled': { label: 'Publish scheduled articles (every 10 minutes)', maxGapHours: 1 },
  'fast-approval': { label: 'Fast approval of startups and AI tools (every 5 minutes)', maxGapHours: 1 },
  'verification-lifecycle': { label: 'Startup verification re-checks and expiry (daily)', maxGapHours: 26 },
  'event-follow-ups': { label: 'Automatic event follow-up emails (every 15 minutes)', maxGapHours: 2 },
  'event-summaries': { label: 'Day-after event summary emails to hosts (daily)', maxGapHours: 26 },
  'event-series': { label: 'Event series: new-event emails to followers and repeat drafts (hourly)', maxGapHours: 3 },
  'weekly-hiring-report': { label: 'Monday hiring report to employers (weekly)', maxGapHours: 170 },
  'job-alerts': { label: 'Weekly job alert emails to site visitors (weekly)', maxGapHours: 170 },
  'startup-follow-digest': { label: 'Weekly email to people who follow startups (weekly)', maxGapHours: 170 },
  'talent-alerts': { label: 'Saved talent search alerts to employers (daily)', maxGapHours: 30 },
  'skill-suggestions': { label: 'AI suggestions for unknown skills (weekly, for admin review)', maxGapHours: 24 * 8 },
  // Saturday 16:00 to Monday 10:00 IST is the longest gap.
  'support-triage': { label: 'Support triage digest to the support inbox (Mon–Sat 10:00 and 16:00 IST)', maxGapHours: 44 },
};

/** Resend plan limits from env: RESEND_DAILY_LIMIT (default 100, the free plan) and RESEND_MONTHLY_LIMIT (default 3000). */
export function emailLimits() {
  const num = (v: string | undefined, d: number) => (v && Number(v) > 0 ? Number(v) : d);
  return { daily: num(process.env.RESEND_DAILY_LIMIT, 100), monthly: num(process.env.RESEND_MONTHLY_LIMIT, 3000) };
}

/**
 * Emails sent: the EmailLog (every individual send from both apps, including host promo batches)
 * plus batch sends it doesn't see: admin newsletters (campaign totals) and admin event campaigns (recipients).
 */
export async function emailUsage(now = new Date()) {
  const day = new Date(now.getTime() - 864e5);
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const campaignSent = async (since: Date) => {
    const [n, ev] = await Promise.all([
      prisma.$queryRaw<{ n: number }[]>`SELECT COALESCE(SUM("totalSent"), 0)::int AS n FROM "NewsletterCampaign" WHERE "sentAt" >= ${since}`.catch(() => [{ n: 0 }]),
      prisma.eventCampaignRecipient.count({ where: { sentAt: { gte: since }, campaign: { creditSource: 'ADMIN' } } }).catch(() => 0),
    ]);
    return (n[0]?.n ?? 0) + ev;
  };
  const [sent24h, failed24h, sentMonth, campaign24h, campaignMonth] = await Promise.all([
    prisma.emailLog.count({ where: { sentAt: { gte: day }, status: 'sent' } }),
    prisma.emailLog.count({ where: { sentAt: { gte: day }, status: 'failed' } }),
    prisma.emailLog.count({ where: { sentAt: { gte: month }, status: 'sent' } }),
    campaignSent(day),
    campaignSent(month),
  ]);
  return { sent24h: sent24h + campaign24h, failed24h, sentMonth: sentMonth + campaignMonth, limits: emailLimits() };
}

/** Estimated OpenAI spend (USD) today and this month, UTC. */
export async function aiSpendUsd(now = new Date()) {
  const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [d, m] = await Promise.all([
    prisma.opsAiCall.aggregate({ where: { createdAt: { gte: day } }, _sum: { costMicroUsd: true } }),
    prisma.opsAiCall.aggregate({ where: { createdAt: { gte: month } }, _sum: { costMicroUsd: true } }),
  ]);
  return { today: (d._sum.costMicroUsd ?? 0) / 1e6, month: (m._sum.costMicroUsd ?? 0) / 1e6 };
}
