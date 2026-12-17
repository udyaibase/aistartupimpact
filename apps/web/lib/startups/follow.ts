import { prisma } from '@udyaibase/database';
import { startupFollowToken } from '@/lib/events/after-event';
import { cached } from '@/lib/cache';
import { notifyFounder } from '@/lib/founder/notify';

/**
 * Following a startup: "tell me when it posts, hires or raises". Not a social feature: there is no feed and no list
 * of who follows. Founders see a count only.
 *
 * Only signed-in visitors can follow: one tap, and the follow belongs to their account, so they can see and change
 * it under Saved. A signed-out visitor is asked to sign in first. One row per startup and email address
 * (StartupFollow).
 */

/** What a follower agrees to, shown under the button and stored with the follow. */
export const FOLLOW_CONSENT = 'Follow this startup and get a weekly email from Udyaibase when it posts, hires or raises. You can unfollow at any time.';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');

/** A follow that counts: confirmed, and not stopped. */
export const ACTIVE_FOLLOW = { confirmedAt: { not: null }, unsubscribedAt: null } as const;

export async function publicStartup(slug: string) {
  return prisma.startup.findFirst({ where: { slug, deletedAt: null, isApproved: true }, select: { id: true, name: true, slug: true } });
}

/** One tap while signed in. */
export async function followAsUser(startupId: string, user: { id: string; email: string }) {
  const email = user.email.trim().toLowerCase();
  const now = new Date();
  return prisma.startupFollow.upsert({
    where: { startupId_email: { startupId, email } },
    create: { startupId, userId: user.id, email, source: 'FOLLOW', emailUpdates: true, consentText: FOLLOW_CONSENT, consentAt: now, confirmedAt: now },
    // Pressing Follow again after an older save, or after unfollowing, is a fresh yes to the email.
    update: { userId: user.id, emailUpdates: true, consentText: FOLLOW_CONSENT, consentAt: now, confirmedAt: now, unsubscribedAt: null },
    select: { id: true },
  }).then(async (follow) => { await noteFollowerMilestone(startupId); return follow; });
}

/** Unfollow while signed in: the row goes, so nothing about it is kept. */
export async function unfollowAsUser(startupId: string, user: { id: string; email: string }) {
  await prisma.startupFollow.deleteMany({ where: { startupId, OR: [{ userId: user.id }, { email: user.email.trim().toLowerCase() }] } });
}

/**
 * Turn the weekly email on or off for every startup a signed-in person follows (or one, with `startupId`). Turning it
 * on is their yes to the email, so the words and the time are stored, and news counts from now, not from before.
 */
export async function setEmailUpdatesAsUser(user: { id: string }, on: boolean, startupId?: string): Promise<number> {
  const mine = { userId: user.id, ...ACTIVE_FOLLOW, ...(startupId ? { startupId } : {}) };
  const now = new Date();
  const done = on
    ? await prisma.startupFollow.updateMany({ where: { ...mine, emailUpdates: false }, data: { emailUpdates: true, consentText: FOLLOW_CONSENT, consentAt: now, lastSentAt: now } })
    : await prisma.startupFollow.updateMany({ where: { ...mine, emailUpdates: true }, data: { emailUpdates: false } });
  return done.count;
}

/** The unfollow link in the weekly email: no sign-in needed, the signed link is the proof. */
export const stopFollowUrl = (followId: string) => `${SITE}/startups/unfollow?t=${encodeURIComponent(startupFollowToken(followId, 'stop'))}`;

/** How many people follow each of these startups, and how many started in the last 7 days. Counts only, never who. */
export async function followerCounts(startupIds: string[]): Promise<{ total: number; newThisWeek: number; byStartup: Record<string, number> }> {
  if (!startupIds.length) return { total: 0, newThisWeek: 0, byStartup: {} };
  const weekAgo = new Date(Date.now() - 7 * 86_400_000);
  const [groups, recent] = await Promise.all([
    prisma.startupFollow.groupBy({ by: ['startupId'], where: { startupId: { in: startupIds }, ...ACTIVE_FOLLOW }, _count: { _all: true } }),
    prisma.startupFollow.count({ where: { startupId: { in: startupIds }, ...ACTIVE_FOLLOW, confirmedAt: { gte: weekAgo } } }),
  ]);
  const byStartup = Object.fromEntries(groups.map((g) => [g.startupId, g._count._all]));
  return { total: groups.reduce((n, g) => n + g._count._all, 0), newThisWeek: recent, byStartup };
}

/** A startup's follower count is shown publicly only from this many: a small number reads as "nobody cares". */
export const PUBLIC_FOLLOWER_MIN = 10;

/** The number shown beside Follow on the startup's page, or null while it is under the minimum. Five-minute cache. */
export async function publicFollowerCount(startupId: string): Promise<number | null> {
  const n = await cached(`startup:followers:${startupId}`, { ttl: 300 }, () => prisma.startupFollow.count({ where: { startupId, ...ACTIVE_FOLLOW } }));
  return n >= PUBLIC_FOLLOWER_MIN ? n : null;
}

/** For the founder's post editor: how many followers of each startup get the weekly email, so will hear about a post. */
export async function emailReach(startupIds: string[]): Promise<Record<string, number>> {
  if (!startupIds.length) return {};
  const groups = await prisma.startupFollow.groupBy({ by: ['startupId'], where: { startupId: { in: startupIds }, ...ACTIVE_FOLLOW, emailUpdates: true }, _count: { _all: true } });
  return Object.fromEntries(groups.map((g) => [g.startupId, g._count._all]));
}

/** Follower counts worth telling a founder about. */
export const FOLLOWER_MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
export const milestoneReached = (count: number): number | null => [...FOLLOWER_MILESTONES].reverse().find((m) => count >= m) ?? null;

/**
 * After a new follow: if the startup has just reached a milestone, put a note in its owner's portal bell. Once per
 * startup and milestone, even if people unfollow and the number is reached again. A number only, never who.
 * Never throws: a follow must not fail because of this.
 */
export async function noteFollowerMilestone(startupId: string): Promise<void> {
  try {
    const count = await prisma.startupFollow.count({ where: { startupId, ...ACTIVE_FOLLOW } });
    const reached = milestoneReached(count);
    if (!reached) return;
    const startup = await prisma.startup.findUnique({ where: { id: startupId }, select: { name: true, slug: true, ownerId: true } });
    if (!startup?.ownerId) return;
    const link = `/founder/analytics?followers=${encodeURIComponent(startup.slug)}-${reached}`;
    const told = await prisma.founderNotification.count({ where: { userId: startup.ownerId, type: 'follower_milestone', link } });
    if (told) return;
    await notifyFounder(startup.ownerId, {
      type: 'follower_milestone',
      title: `${startup.name} has ${reached.toLocaleString('en-IN')} followers`,
      message: `${reached.toLocaleString('en-IN')} people now follow ${startup.name}. They hear about it in their weekly email when you post an update, open a job or add a milestone.`,
      link,
    });
  } catch (err) {
    console.error('[follow-milestone]', err instanceof Error ? err.message : 'unknown error');
  }
}
