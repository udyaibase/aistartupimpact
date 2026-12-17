import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { getUserSession } from '@/lib/user-session';
import { apiRateLimit, checkRateLimit, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { followToolAsUser, publicTool, publicToolFollowerCount, setToolEmailUpdatesAsUser, unfollowToolAsUser } from '@/lib/tools/follow';

export const dynamic = 'force-dynamic';

// The folder is [id] to match the other routes under /api/tools; what arrives here is the tool's slug.
// The same shape as /api/startups/[id]/follow, so the one Follow button works for both.
type Ctx = { params: Promise<{ id: string }> };
const tooMany = (reset: number) => NextResponse.json({ success: false, error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });

/** Does the signed-in visitor follow this tool, and do they get its emails? `followers` is public, from 10 up. */
export async function GET(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const [user, tool] = await Promise.all([getUserSession(), publicTool(slug)]);
  const followers = tool ? await publicToolFollowerCount(tool.slug).catch(() => null) : null;
  if (!user?.id) return NextResponse.json({ following: false, emailUpdates: false, signedIn: false, followers });
  if (!tool) return NextResponse.json({ following: false, emailUpdates: false, signedIn: true, followers });
  const saved = await prisma.savedTool.findUnique({ where: { userId_toolSlug: { userId: user.id, toolSlug: tool.slug } }, select: { emailUpdates: true } });
  return NextResponse.json({ following: !!saved, emailUpdates: saved?.emailUpdates ?? false, signedIn: true, followers });
}

/** Follow: signed-in visitors only. Signed out, the page asks them to sign in and follows for them afterwards. */
export async function POST(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in to follow.' }, { status: 401 });
  const limit = await checkRateLimit(apiRateLimit, `tool-follow:user:${user.id}`);
  if (!limit.success) return tooMany(limit.reset);
  const tool = await publicTool(slug);
  if (!tool) return NextResponse.json({ success: false, error: 'Tool not found.' }, { status: 404 });
  await followToolAsUser(tool.slug, user.id);
  return NextResponse.json({ success: true, following: true });
}

/** Turn the weekly email on or off for a tool the signed-in visitor follows. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in.' }, { status: 401 });
  const limit = await checkRateLimit(apiRateLimit, `tool-follow:user:${user.id}`);
  if (!limit.success) return tooMany(limit.reset);
  const body = await request.json().catch(() => ({}));
  if (typeof body?.emailUpdates !== 'boolean') return NextResponse.json({ success: false, error: 'Nothing to change.' }, { status: 400 });
  const tool = await publicTool(slug);
  if (!tool) return NextResponse.json({ success: false, error: 'Tool not found.' }, { status: 404 });
  if (body.emailUpdates) await followToolAsUser(tool.slug, user.id);
  else await setToolEmailUpdatesAsUser(user.id, false, tool.slug);
  return NextResponse.json({ success: true, emailUpdates: body.emailUpdates });
}

/** Unfollow (signed in). */
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const { id: slug } = await params;
  const user = await getUserSession();
  if (!user?.id) return NextResponse.json({ success: false, error: 'Please sign in.' }, { status: 401 });
  await unfollowToolAsUser(slug.slice(0, 200), user.id);
  return NextResponse.json({ success: true, following: false });
}
