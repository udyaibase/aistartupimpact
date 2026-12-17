import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { getUserSession } from '@/lib/user-session';
import { apiRateLimit, checkRateLimit, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { followAsUser, publicFollowerCount, publicStartup, unfollowAsUser } from '@/lib/startups/follow';

export const dynamic = 'force-dynamic';

// The folder is [id] to match the other routes under /api/startups; what arrives here is the startup's slug.
type Ctx = { params: Promise<{ id: string }> };
const tooMany = (reset: number) => NextResponse.json({ success: false, error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });

/**
 * Does the signed-in visitor follow this startup, and do they get its emails? Signed out: always "no".
 * `followers` is the public count, for everyone: a number from 10 followers, null below that.
 */
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const [user, startup] = await Promise.all([getUserSession(), publicStartup(slug)]);
  const followers = startup ? await publicFollowerCount(startup.id).catch(() => null) : null;
  if (!user?.id) return NextResponse.json({ following: false, emailUpdates: false, signedIn: false, followers });
  if (!startup) return NextResponse.json({ following: false, emailUpdates: false, signedIn: true, followers });
  const follow = await prisma.startupFollow.findFirst({
    where: { startupId: startup.id, userId: user.id, confirmedAt: { not: null }, unsubscribedAt: null },
    select: { emailUpdates: true },
  });
  return NextResponse.json({ following: !!follow, emailUpdates: follow?.emailUpdates ?? false, signedIn: true, followers });
}

/** Follow: signed-in visitors only. Signed out, the page asks them to sign in and follows for them afterwards. */
export async function POST(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in to follow.' }, { status: 401 });
  const limit = await checkRateLimit(apiRateLimit, `startup-follow:user:${user.id}`);
  if (!limit.success) return tooMany(limit.reset);

  const startup = await publicStartup(slug);
  if (!startup) return NextResponse.json({ success: false, error: 'Startup not found.' }, { status: 404 });
  await followAsUser(startup.id, { id: user.id, email: user.email });
  return NextResponse.json({ success: true, following: true });
}

/** Turn the weekly email on or off for a startup the signed-in visitor follows. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in.' }, { status: 401 });
  const limit = await checkRateLimit(apiRateLimit, `startup-follow:user:${user.id}`);
  if (!limit.success) return tooMany(limit.reset);
  const body = await request.json().catch(() => ({}));
  if (typeof body?.emailUpdates !== 'boolean') return NextResponse.json({ success: false, error: 'Nothing to change.' }, { status: 400 });
  const startup = await publicStartup(slug);
  if (!startup) return NextResponse.json({ success: false, error: 'Startup not found.' }, { status: 404 });
  if (body.emailUpdates) {
    // Turning the email on is the same yes as pressing Follow (and records it).
    await followAsUser(startup.id, { id: user.id, email: user.email });
  } else {
    await prisma.startupFollow.updateMany({ where: { startupId: startup.id, userId: user.id }, data: { emailUpdates: false } });
  }
  return NextResponse.json({ success: true, emailUpdates: body.emailUpdates });
}

/** Unfollow (signed in). */
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in.' }, { status: 401 });
  const startup = await prisma.startup.findFirst({ where: { slug }, select: { id: true } });
  if (startup) await unfollowAsUser(startup.id, { id: user.id, email: user.email });
  return NextResponse.json({ success: true, following: false });
}
