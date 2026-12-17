import { jwtSecret } from '@/lib/jwt-secret';
import { randomUUID } from 'crypto';
import { SignJWT, jwtVerify } from 'jose';
import { prisma } from '@udyaibase/database';
import { founderNudgeHtml } from '@udyaibase/utils';
import { sendEmail } from '@/lib/email/send';
import { JOB_BUDGET_MS, deadlineIn, inGroups, readJobState, writeJobState } from '@/lib/email/bulk';
import { logFounderActivity } from '@/lib/founder/activity';
import { engagementContent, pickEngagementEmail, type EngagementEmail, type FounderFacts, type SentEmail } from '@/lib/founder/engagement';
import { missingFromFounder, missingFromStartup } from '@/lib/founder/profile-strength';

const DAY = 86_400_000;
const MAX_PER_RUN = 200;
const secret = () => jwtSecret(process.env.FOUNDER_JWT_SECRET, 'FOUNDER_JWT_SECRET');
const site = () => process.env.NEXT_PUBLIC_WEB_URL || 'https://udyaibase.com';

/** Off until FOUNDER_ENGAGEMENT_EMAILS is set to "on". While off, a run only reports what it would send. */
export const engagementEmailsEnabled = () => process.env.FOUNDER_ENGAGEMENT_EMAILS === 'on';

export const unsubscribeToken = (founderId: string) =>
  new SignJWT({ founderId, purpose: 'founder-emails' }).setProtectedHeader({ alg: 'HS256' }).setIssuedAt().sign(secret());

export async function founderFromUnsubscribeToken(token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.purpose === 'founder-emails' && typeof payload.founderId === 'string' ? payload.founderId : null;
  } catch {
    return null;
  }
}

// The lists of what is missing live in one place, shared with the dashboard card.
export { missingFromStartup } from '@/lib/founder/profile-strength';

async function factsFor(founder: { id: string; name: string; createdAt: Date; lastLoginAt: Date | null; avatar?: string | null; bio?: string | null; linkedin?: string | null; headline?: string | null; city?: string | null; expertise?: string[]; openTo?: string[] }, lastSeen: Date | null, now: number): Promise<FounderFacts> {
  const daysAgo = (d: Date) => Math.floor((now - new Date(d).getTime()) / DAY);
  const [startup, tool] = await Promise.all([
    prisma.startup.findFirst({
      where: { ownerId: founder.id, deletedAt: null },
      select: { id: true, name: true, slug: true, isApproved: true, isVerified: true, logoUrl: true, description: true, foundersData: true, linkedinUrl: true, headquartersCity: true, updatedAt: true },
    }),
    prisma.aiTool.findFirst({
      where: { ownerId: founder.id, deletedAt: null },
      select: { id: true, name: true, slug: true, status: true, logoUrl: true, updatedAt: true },
    }),
  ]);

  const listing: FounderFacts['listing'] = startup
    ? { name: startup.name, slug: startup.slug, kind: 'startup', isLive: startup.isApproved, isVerified: startup.isVerified, missing: missingFromStartup(startup), updatedDaysAgo: daysAgo(startup.updatedAt) }
    : tool
      ? { name: tool.name, slug: tool.slug, kind: 'tool', isLive: tool.status === 'APPROVED' || tool.status === 'FEATURED', isVerified: false, missing: tool.logoUrl ? [] : ['a logo'], updatedDaysAgo: daysAgo(tool.updatedAt) }
      : null;

  const entityId = startup?.id ?? tool?.id;
  const since = new Date(now - 7 * DAY);
  const since30 = new Date(now - 30 * DAY);
  const [views30, views, lastPost, openJobs, upcomingEvents] = await Promise.all([
    entityId
      ? prisma.$queryRaw<{ n: number }[]>`SELECT COALESCE(SUM(views), 0)::int AS n FROM "AnalyticsDaily" WHERE "entityType" = ${startup ? 'STARTUP' : 'TOOL'} AND "entityId" = ${entityId} AND date >= ${since30}`
      : [{ n: 0 }],
    entityId
      ? prisma.$queryRaw<{ n: number }[]>`SELECT COALESCE(SUM(views), 0)::int AS n FROM "AnalyticsDaily" WHERE "entityType" = ${startup ? 'STARTUP' : 'TOOL'} AND "entityId" = ${entityId} AND date >= ${since}`
      : [{ n: 0 }],
    startup ? prisma.article.findFirst({ where: { startupId: startup.id, deletedAt: null, type: { in: ['FOUNDER_STORY', 'STARTUP_UPDATE'] } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }) : null,
    startup ? prisma.jobBoardListing.count({ where: { startupId: startup.id, status: 'OPEN', deletedAt: null } }) : 0,
    startup ? prisma.event.count({ where: { startupId: startup.id, deletedAt: null, endAt: { gte: new Date(now) } } }) : 0,
  ]);

  return {
    name: founder.name,
    accountAgeDays: daysAgo(founder.createdAt),
    listing,
    founderMissing: missingFromFounder({ avatar: founder.avatar ?? null, bio: founder.bio ?? null, linkedin: founder.linkedin ?? null, headline: founder.headline, city: founder.city, expertise: founder.expertise, openTo: founder.openTo }),
    viewsLast7Days: views[0]?.n ?? 0,
    viewsLast30Days: views30[0]?.n ?? 0,
    daysSinceLastPost: lastPost ? daysAgo(lastPost.createdAt) : null,
    openJobs,
    upcomingEvents,
    lastSignInDaysAgo: lastSeen ? daysAgo(lastSeen) : null,
  };
}

export type EngagementRun = { enabled: boolean; checked: number; optedOut: number; wouldSend: Record<string, number>; sent: number; failed: number; done: boolean };

const PAGE = 300;
const STATE = 'founder-engagement';
type Founder = { id: string; email: string; name: string; createdAt: Date; lastLoginAt: Date | null; avatar: string | null; bio: string | null; linkedin: string | null; headline: string | null; city: string | null; expertise: string[]; openTo: string[] };

/**
 * One daily run. Skips anyone suspended, deactivated, deleted, unverified or opted out. With sending off, it changes
 * nothing and only reports the counts.
 *
 * Founders are read 300 at a time, and what was sent before and the last sign-in are read once per 300, not once per
 * founder. The run stops at the daily limit or near the time limit and saves where it stopped; the next day starts
 * from there and goes round, so every founder gets their turn.
 */
export async function runFounderEngagement(now = Date.now(), opts: { budgetMs?: number } = {}): Promise<EngagementRun> {
  const enabled = engagementEmailsEnabled();
  const overTime = deadlineIn(opts.budgetMs ?? JOB_BUDGET_MS);
  const run: EngagementRun = { enabled, checked: 0, optedOut: 0, wouldSend: {}, sent: 0, failed: 0, done: true };
  const startAfter = (await readJobState<{ after: string }>(STATE))?.after ?? '';
  let after = startAfter;
  let wrapped = false;

  pages: for (;;) {
    if (overTime()) { run.done = false; break; }
    const founders: Founder[] = await prisma.founderUser.findMany({
      where: {
        status: 'ACTIVE', emailVerified: true, deactivatedAt: null, deletedAt: null,
        // After going round to the start, stop where this run began.
        ...(after || wrapped ? { id: { ...(after ? { gt: after } : {}), ...(wrapped && startAfter ? { lte: startAfter } : {}) } } : {}),
      },
      orderBy: { id: 'asc' },
      take: PAGE,
      select: { id: true, email: true, name: true, createdAt: true, lastLoginAt: true, avatar: true, bio: true, linkedin: true, headline: true, city: true, expertise: true, openTo: true },
    });
    if (!founders?.length) {
      if (!wrapped && startAfter) { wrapped = true; after = ''; continue; }
      after = '';
      break;
    }
    const ids = founders.map((f) => f.id);
    const [settings, log, signIns] = await Promise.all([
      prisma.founder_settings.findMany({ where: { user_id: { in: ids }, email_notifications: false }, select: { user_id: true } }),
      prisma.founderActivityLog.findMany({ where: { founderId: { in: ids }, action: 'engagement_email' }, select: { founderId: true, metadata: true, createdAt: true } }),
      // Most sign-ins go through the main account, so the activity log knows better than lastLoginAt.
      prisma.founderActivityLog.groupBy({ by: ['founderId'], where: { founderId: { in: ids }, action: 'signed_in' }, _max: { createdAt: true } }),
    ]);
    const optedOut = new Set(settings.map((s) => s.user_id));
    const history = new Map<string, SentEmail[]>();
    for (const l of log) {
      const item: SentEmail = { type: (l.metadata as { type?: EngagementEmail } | null)?.type ?? 'views_report', daysAgo: (now - new Date(l.createdAt).getTime()) / DAY };
      const list = history.get(l.founderId); if (list) list.push(item); else history.set(l.founderId, [item]);
    }
    const lastSignIn = new Map(signIns.map((s) => [s.founderId, s._max.createdAt]));

    // Work out who gets which email, eight founders at a time; then send one by one so the daily limit is exact.
    const picks = await inGroups(founders, 8, async (founder) => {
      if (optedOut.has(founder.id)) return null;
      try {
        const seen = [founder.lastLoginAt, lastSignIn.get(founder.id)].filter((d): d is Date => !!d).map((d) => new Date(d).getTime());
        const facts = await factsFor(founder, seen.length ? new Date(Math.max(...seen)) : null, now);
        const type = pickEngagementEmail(facts, history.get(founder.id) ?? []);
        return type ? { facts, type } : null;
      } catch (err) {
        console.error('[founder-engagement] failed for one founder', err instanceof Error ? err.message : 'unknown error');
        return 'failed' as const;
      }
    });

    for (let i = 0; i < founders.length; i++) {
      const founder = founders[i]!, pick = picks[i];
      if (run.sent + run.failed >= MAX_PER_RUN) { run.done = false; break pages; }
      after = founder.id;
      run.checked += 1;
      if (optedOut.has(founder.id)) { run.optedOut += 1; continue; }
      if (pick === 'failed') { run.failed += 1; continue; }
      if (!pick) continue;
      run.wouldSend[pick.type] = (run.wouldSend[pick.type] ?? 0) + 1;
      if (!enabled) continue;
      try {
        if (await sendOne(founder, pick.type, pick.facts)) run.sent += 1; else run.failed += 1;
      } catch (err) {
        run.failed += 1;
        console.error('[founder-engagement] failed for one founder', err instanceof Error ? err.message : 'unknown error');
      }
    }
    if (founders.length < PAGE && (wrapped || !startAfter)) { after = ''; break; }
  }
  // With sending off nothing was done, so there is no place to remember.
  if (enabled && after !== startAfter) await writeJobState(STATE, { after });
  return run;
}

/** Send one founder their email and note it in their activity and bell. True when the email went out. */
async function sendOne(founder: Founder, type: EngagementEmail, facts: FounderFacts): Promise<boolean> {
  const content = engagementContent(type, facts);
  const separator = content.ctaPath.includes('?') ? '&' : '?';
  const unsubscribeUrl = `${site()}/email-preferences?token=${await unsubscribeToken(founder.id)}`;
  const oneClick = unsubscribeUrl.replace('/email-preferences?', '/api/founder/email-preferences?');
  const result = await sendEmail({
    to: founder.email,
    subject: content.subject,
    html: founderNudgeHtml({
      name: facts.name,
      title: content.title,
      paragraphs: content.paragraphs,
      ctaLabel: content.ctaLabel,
      ctaUrl: `${site()}${content.ctaPath}${separator}utm_source=founder_email&utm_medium=email&utm_campaign=${type}`,
      unsubscribeUrl,
    }),
    type: `founder_${type}`,
    headers: { 'List-Unsubscribe': `<${oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  });
  if (!result.success) return false;
  await logFounderActivity(founder.id, 'engagement_email', { metadata: { type } });
  // The same nudge in the portal's bell, for whoever misses the email.
  await prisma.founderNotification.create({
    data: { id: randomUUID(), userId: founder.id, type, title: content.title, message: content.paragraphs[0], link: content.ctaPath },
  }).catch(() => { /* the email already went out */ });
  return true;
}
