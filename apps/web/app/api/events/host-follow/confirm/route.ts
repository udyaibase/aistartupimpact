import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { verifyHostFollowToken } from '@/lib/events/after-event';

export const dynamic = 'force-dynamic';

/** The link in the confirmation email. */
export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get('t');
  const id = verifyHostFollowToken(t, 'confirm');
  const f = id ? await prisma.eventOrganizerFollower.findUnique({ where: { id }, select: { id: true, confirmedAt: true } }) : null;
  if (!f) return NextResponse.redirect(new URL('/events', request.url));
  if (!f.confirmedAt) await prisma.eventOrganizerFollower.update({ where: { id: f.id }, data: { confirmedAt: new Date(), unsubscribedAt: null } });
  return NextResponse.redirect(new URL(`/events/hosts/following?t=${encodeURIComponent(t!)}`, request.url));
}
