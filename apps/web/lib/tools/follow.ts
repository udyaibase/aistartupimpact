import { prisma } from '@udyaibase/database';
import { cached } from '@/lib/cache';
import { toolFollowToken } from '@/lib/events/after-event';
import { PUBLIC_FOLLOWER_MIN } from '@/lib/startups/follow';

/**
 * Following an AI tool, the same idea as following a startup (lib/startups/follow.ts): signed-in visitors only, one
 * tap, and with emails on the tool's news joins their one weekly email. Not a social feature: nobody sees who
 * follows, only how many.
 *
 * A saved tool is the follow (SavedTool): the Follow button on a tool's page saves it with emails on; the bookmark on
 * a tool card saves it with emails off, since a bookmark never asked about email. Unfollowing removes the row.
 */

/** What a follower agrees to, shown under the button and stored with the follow. */
export const TOOL_FOLLOW_CONSENT = 'Follow this AI tool and get a weekly email from Udyaibase when there is news about it. You can unfollow at any time.';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');

export async function publicTool(slug: string) {
  return prisma.aiTool.findFirst({ where: { slug, deletedAt: null, status: 'APPROVED' }, select: { id: true, name: true, slug: true } });
}

/** One tap while signed in: saves the tool if it wasn't, and turns the weekly email on. News counts from now. */
export async function followToolAsUser(toolSlug: string, userId: string) {
  const now = new Date();
  const existing = await prisma.savedTool.findUnique({ where: { userId_toolSlug: { userId, toolSlug } }, select: { id: true } });
  if (existing) {
    return prisma.savedTool.update({ where: { id: existing.id }, data: { emailUpdates: true, consentText: TOOL_FOLLOW_CONSENT, consentAt: now, lastSentAt: now }, select: { id: true } });
  }
  const made = await prisma.savedTool.create({ data: { userId, toolSlug, emailUpdates: true, consentText: TOOL_FOLLOW_CONSENT, consentAt: now, lastSentAt: now }, select: { id: true } });
  await prisma.aiTool.updateMany({ where: { slug: toolSlug }, data: { saveCount: { increment: 1 } } });
  return made;
}

/** Unfollow: the row goes, so nothing about it is kept. */
export async function unfollowToolAsUser(toolSlug: string, userId: string): Promise<void> {
  const gone = await prisma.savedTool.deleteMany({ where: { userId, toolSlug } });
  if (gone.count) await prisma.aiTool.updateMany({ where: { slug: toolSlug, saveCount: { gt: 0 } }, data: { saveCount: { decrement: 1 } } });
}

/** Weekly email on or off for every tool a signed-in person follows (or one, with `toolSlug`). On is their yes to the email. */
export async function setToolEmailUpdatesAsUser(userId: string, on: boolean, toolSlug?: string): Promise<number> {
  const mine = { userId, ...(toolSlug ? { toolSlug } : {}) };
  const now = new Date();
  const done = on
    ? await prisma.savedTool.updateMany({ where: { ...mine, emailUpdates: false }, data: { emailUpdates: true, consentText: TOOL_FOLLOW_CONSENT, consentAt: now, lastSentAt: now } })
    : await prisma.savedTool.updateMany({ where: { ...mine, emailUpdates: true }, data: { emailUpdates: false } });
  return done.count;
}

/** The number shown beside Follow on the tool's page, or null while it is under the minimum. Five-minute cache. */
export async function publicToolFollowerCount(toolSlug: string): Promise<number | null> {
  const n = await cached(`tool:followers:${toolSlug}`, { ttl: 300 }, () => prisma.savedTool.count({ where: { toolSlug } }));
  return n >= PUBLIC_FOLLOWER_MIN ? n : null;
}

/** The unfollow link in the weekly email: no sign-in needed, the signed link is the proof. */
export const stopToolFollowUrl = (savedId: string) => `${SITE}/startups/unfollow?k=tool&t=${encodeURIComponent(toolFollowToken(savedId, 'stop'))}`;
