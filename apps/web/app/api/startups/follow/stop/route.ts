import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { verifyStartupFollowToken, verifyToolFollowToken } from '@/lib/events/after-event';
import { unfollowToolAsUser } from '@/lib/tools/follow';
import { apiRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Unfollow from a link in an email. A POST, made by the button on /startups/unfollow, so a mail scanner that merely
 * opens the link doesn't unfollow anyone. The link itself is the proof: no sign-in needed.
 *
 * With `a=all` (the weekly email's "Stop all these emails", and the mail app's own Unsubscribe button, which posts
 * here directly) it stops the emails for every startup that address follows. People with an account keep their list;
 * a follow made by email alone has nothing else to it, so it ends.
 */
export async function POST(request: NextRequest) {
  const { success, reset } = await checkRateLimit(apiRateLimit, `startup-follow-stop:${getClientIdentifier(request)}`); // generous: mail providers send everyone's one-click unsubscribes from a few shared addresses, and the signed link is the proof
  if (!success) return NextResponse.json({ success: false, error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const body = await request.json().catch(() => ({}));
  const q = request.nextUrl.searchParams;
  const token = body?.t ?? q.get('t');
  const all = (body?.a ?? q.get('a')) === 'all';
  // `k=tool`: the link is for a followed AI tool (it signs the saved-tool row) rather than a followed startup.
  const tool = (body?.k ?? q.get('k')) === 'tool';
  const action = all ? 'stop-all' : 'stop';
  const id = tool ? verifyToolFollowToken(token, action) : verifyStartupFollowToken(token, action);
  if (!id) return NextResponse.json({ success: false, error: 'This link isn’t valid.' }, { status: 400 });
  const now = new Date();

  if (!all) {
    if (tool) {
      const saved = await prisma.savedTool.findUnique({ where: { id }, select: { userId: true, toolSlug: true } });
      if (saved) await unfollowToolAsUser(saved.toolSlug, saved.userId);
    } else {
      await prisma.startupFollow.updateMany({ where: { id }, data: { unsubscribedAt: now, emailUpdates: false } });
    }
    return NextResponse.json({ success: true });
  }

  // Stop everything for this person: find them from whichever follow the link signs, then turn the emails off for
  // every startup and every tool they follow.
  let email: string | null = null;
  let userId: string | null = null;
  if (tool) {
    const saved = await prisma.savedTool.findUnique({ where: { id }, select: { userId: true, WebUser: { select: { email: true } } } });
    if (saved) { userId = saved.userId; email = saved.WebUser.email.trim().toLowerCase(); }
  } else {
    const follow = await prisma.startupFollow.findUnique({ where: { id }, select: { email: true, userId: true } });
    if (follow) {
      email = follow.email;
      userId = follow.userId ?? (await prisma.webUser.findFirst({ where: { email: { equals: follow.email, mode: 'insensitive' } }, select: { id: true } }))?.id ?? null;
    }
  }
  if (email) {
    await prisma.$transaction([
      prisma.startupFollow.updateMany({ where: { email, userId: null, unsubscribedAt: null }, data: { unsubscribedAt: now, emailUpdates: false } }),
      prisma.startupFollow.updateMany({ where: { email, emailUpdates: true }, data: { emailUpdates: false } }),
    ]);
  }
  if (userId) await prisma.savedTool.updateMany({ where: { userId, emailUpdates: true }, data: { emailUpdates: false } });
  return NextResponse.json({ success: true });
}
