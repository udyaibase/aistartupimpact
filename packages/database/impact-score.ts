import { prisma } from './index';
import { calculateImpactScore, IMPACT_RECENT_DAYS, type ImpactInputs } from './impact-score-formula';

export * from './impact-score-formula';

/**
 * Reading what the impact score needs from the database, and keeping the stored score (Startup.impactScore, which
 * search orders by) up to date. Shared by both apps.
 *
 * Part of the score moves with time: whether the startup is hiring, whether it posted in the last 90 days, how many
 * people follow it. So besides refreshing a startup when it is saved or approved, every startup is refreshed once a
 * day (the data-retention job).
 */

const DAY = 864e5;
/** A startup's employer account counts as theirs only when the link between the two was proven. */
const PROVEN_CLAIM = ['DOMAIN_OTP', 'DNS_TXT', 'ADMIN', 'FOUNDER'];

/** Everything the formula needs for these startups, by startup id. Startups that don't exist are simply absent. */
export async function impactInputs(startupIds: string[], now: Date = new Date()): Promise<Map<string, ImpactInputs>> {
  const out = new Map<string, ImpactInputs>();
  const ids = [...new Set(startupIds)].filter(Boolean);
  if (!ids.length) return out;
  const since = new Date(now.getTime() - IMPACT_RECENT_DAYS * DAY);

  const [startups, funding, jobs, posts, milestones, follows] = await Promise.all([
    prisma.startup.findMany({
      where: { id: { in: ids } },
      select: { id: true, stage: true, foundedYear: true, employeeCount: true, isVerified: true, logoUrl: true, description: true, websiteUrl: true, founders: true, foundersData: true },
    }),
    prisma.fundingRound.groupBy({ by: ['startupId'], where: { startupId: { in: ids } }, _sum: { amountUsd: true } }),
    prisma.jobBoardListing.findMany({
      where: {
        status: 'OPEN', deletedAt: null, moderationHold: false, isGeneral: false,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        Employer: { startupId: { in: ids }, startupClaimMethod: { in: PROVEN_CLAIM as never } },
      },
      take: 5000,
      select: { Employer: { select: { startupId: true } } },
    }),
    prisma.article.groupBy({ by: ['startupId'], where: { startupId: { in: ids }, status: 'PUBLISHED', deletedAt: null, publishedAt: { gt: since, lte: now } }, _count: { _all: true } }),
    prisma.founderMilestone.groupBy({ by: ['startupId'], where: { startupId: { in: ids }, status: 'ACTIVE', isPublic: true, createdAt: { gt: since } }, _count: { _all: true } }),
    prisma.startupFollow.groupBy({ by: ['startupId'], where: { startupId: { in: ids }, confirmedAt: { not: null }, unsubscribedAt: null }, _count: { _all: true } }),
  ]);

  const raised = new Map(funding.map((g) => [g.startupId, Number(g._sum.amountUsd ?? 0)]));
  const openJobs = new Map<string, number>();
  for (const j of jobs) { const id = j.Employer?.startupId; if (id) openJobs.set(id, (openJobs.get(id) ?? 0) + 1); }
  const recent = new Map<string, number>();
  for (const g of posts) if (g.startupId) recent.set(g.startupId, (recent.get(g.startupId) ?? 0) + g._count._all);
  for (const g of milestones) recent.set(g.startupId, (recent.get(g.startupId) ?? 0) + g._count._all);
  const followers = new Map(follows.map((g) => [g.startupId, g._count._all]));

  for (const s of startups) {
    const hasFounders = (Array.isArray(s.founders) && s.founders.some((f) => String(f).trim())) || (Array.isArray(s.foundersData) && s.foundersData.length > 0);
    out.set(s.id, {
      totalFundingUsdCents: raised.get(s.id) ?? 0,
      employeeCount: s.employeeCount,
      stage: s.stage,
      foundedYear: s.foundedYear,
      isVerified: s.isVerified,
      profile: { logo: !!s.logoUrl, description: (s.description ?? '').trim().length >= 80, website: !!s.websiteUrl, founders: hasFounders },
      openJobs: openJobs.get(s.id) ?? 0,
      recentUpdates: recent.get(s.id) ?? 0,
      followers: followers.get(s.id) ?? 0,
    });
  }
  return out;
}

/**
 * Works out the score again from what is in the database now and stores it where it changed. With no ids: every
 * startup that isn't deleted. Never throws for a single startup's sake: a save or an approval must not fail because
 * the score couldn't be refreshed.
 */
export async function refreshImpactScores(startupIds?: string[], now: Date = new Date()): Promise<{ checked: number; changed: number }> {
  let checked = 0, changed = 0;
  try {
    const all = startupIds ?? (await prisma.startup.findMany({ where: { deletedAt: null }, select: { id: true } })).map((s) => s.id);
    for (let i = 0; i < all.length; i += 200) {
      const chunk = all.slice(i, i + 200);
      const stored = await prisma.startup.findMany({ where: { id: { in: chunk } }, select: { id: true, impactScore: true } });
      const inputs = await impactInputs(chunk, now);
      for (const s of stored) {
        const input = inputs.get(s.id);
        if (!input) continue;
        checked++;
        const total = calculateImpactScore(input, now).total;
        if (Number(s.impactScore ?? -1) === total) continue;
        await prisma.startup.update({ where: { id: s.id }, data: { impactScore: total }, select: { id: true } });
        changed++;
      }
    }
  } catch (err) {
    console.error('[impact-score] refresh failed', err instanceof Error ? err.message : err);
  }
  return { checked, changed };
}
