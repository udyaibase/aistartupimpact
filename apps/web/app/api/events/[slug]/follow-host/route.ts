import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { authRateLimit, checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders } from '@/lib/rate-limit';
import { EMAIL_SHAPE, hostOfEvent, sendHostFollowConfirmation } from '@/lib/events/host-follow';
import { getUserSession } from '@/lib/user-session';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * The signed-in reader's own address, and whether it is already proven theirs: they signed in with Google (no
 * password on the account) or confirmed the address. A proven address needs no second confirmation email.
 */
async function signedInAddress(): Promise<{ email: string; proven: boolean } | null> {
  const session = await getUserSession();
  if (!session?.id) return null;
  const rows: any[] = await sql`SELECT email, ("emailVerifiedAt" IS NOT NULL OR "passwordHash" IS NULL) AS proven FROM "WebUser" WHERE id = ${session.id} LIMIT 1`;
  const email = String(rows[0]?.email ?? '').trim().toLowerCase();
  return EMAIL_SHAPE.test(email) ? { email, proven: rows[0].proven === true } : null;
}

/** Whether the signed-in reader follows this event's host (so the button can say "Following"). Signed out: always false. */
export async function GET(_request: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const me = await signedInAddress();
  if (!me) return NextResponse.json({ signedIn: false, following: false });
  const event = await hostOfEvent(slug);
  if (!event) return NextResponse.json({ signedIn: true, following: false });
  const f = await prisma.eventOrganizerFollower.findUnique({ where: { organizerId_email: { organizerId: event.organizer.id, email: me.email } }, select: { confirmedAt: true, unsubscribedAt: true } });
  return NextResponse.json({ signedIn: true, following: !!f?.confirmedAt && !f.unsubscribedAt });
}

/**
 * Follow the host of this event. A signed-in reader follows with one press, using their account address (and
 * `unfollow: true` stops it). Anyone else types an address and gets a confirmation email; for them the answer is
 * the same whether or not that address already follows.
 */
export async function POST(request: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { success, reset } = await checkRateLimit(authRateLimit, `host-follow:${getClientIdentifier(request)}`);
  if (!success) return NextResponse.json({ success: false, error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const body = await request.json().catch(() => ({}));
  // Bots fill every field; people never see this one.
  if (typeof body?.website === 'string' && body.website.trim()) return NextResponse.json({ success: true });
  const me = await signedInAddress();
  // Signed in: always the account's own address, whatever the request says.
  const email = me ? me.email : String(body?.email ?? '').trim().toLowerCase().slice(0, 200);
  if (!EMAIL_SHAPE.test(email)) return NextResponse.json({ success: false, error: 'Enter a valid email address.' }, { status: 400 });
  const event = await hostOfEvent(slug);
  if (!event) return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
  const organizerId = event.organizer.id;

  if (me && body?.unfollow === true) {
    await prisma.eventOrganizerFollower.updateMany({ where: { organizerId, email, unsubscribedAt: null }, data: { unsubscribedAt: new Date() } });
    return NextResponse.json({ success: true, following: false });
  }
  if (me?.proven) {
    await prisma.eventOrganizerFollower.upsert({
      where: { organizerId_email: { organizerId, email } },
      create: { organizerId, email, confirmedAt: new Date() },
      update: { confirmedAt: new Date(), unsubscribedAt: null },
    });
    return NextResponse.json({ success: true, following: true });
  }

  const existing = await prisma.eventOrganizerFollower.findUnique({ where: { organizerId_email: { organizerId, email } } });
  if (existing?.confirmedAt && !existing.unsubscribedAt) return NextResponse.json({ success: true });
  const f = existing
    ? await prisma.eventOrganizerFollower.update({ where: { id: existing.id }, data: { confirmedAt: null, unsubscribedAt: null } })
    : await prisma.eventOrganizerFollower.create({ data: { organizerId, email } });
  // Per-address limit too, so nobody can use this to flood someone's inbox.
  const perAddress = await checkRateLimit(authRateLimit, `host-follow-to:${email}`);
  if (perAddress.success) await sendHostFollowConfirmation(f, event.organizer.name);
  return NextResponse.json({ success: true });
}
