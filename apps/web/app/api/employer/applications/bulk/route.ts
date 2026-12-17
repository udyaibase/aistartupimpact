import { NextRequest, NextResponse } from 'next/server';
import type { JobBoardAppStatus } from '@prisma/client';
import { employerContext, saveBookingUrl } from '@/lib/employer/applications';
import { MOVABLE, moveApplications } from '@/lib/employer/pipeline';
import { parseExitInput } from '@/lib/employer/exit-reasons';
import { writeLimited } from '@/lib/employer/write-limit';
import { employerApi } from '@/lib/employer/api-session';
import { needsDecisionOwner } from '@/lib/employer/decisions';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Move many candidates at once (e.g. reject 150). The client sends a batchKey (UUID);
 * retrying with the same key never re-moves or re-emails anyone.
 */
export async function POST(request: NextRequest) {
  const limited = await writeLimited(request, 'applications/bulk');
  if (limited) return limited;
  const guard = await employerApi('candidates.move');
  if (guard.error) return guard.error;
  const session = guard.session;

  const b = await request.json().catch(() => ({}));
  const toStatus = b.toStatus as JobBoardAppStatus;
  const ids = Array.isArray(b.ids) ? b.ids.filter((x: unknown) => typeof x === 'string').slice(0, 1000) : [];
  const batchKey = typeof b.batchKey === 'string' && /^[\w-]{8,64}$/.test(b.batchKey) ? b.batchKey : null;
  if (!MOVABLE.includes(toStatus)) return NextResponse.json({ error: 'Choose a stage.' }, { status: 400 });
  if (!ids.length) return NextResponse.json({ error: 'Select at least one candidate.' }, { status: 400 });
  if (!batchKey) return NextResponse.json({ error: 'Missing batch key.' }, { status: 400 });
  const exit = parseExitInput(toStatus, b);
  if (!exit.ok) return NextResponse.json({ error: exit.error, field: exit.field }, { status: 400 });
  const blocked = await needsDecisionOwner(session, ids, toStatus);
  if (blocked) return NextResponse.json({ error: `${blocked} of these ${blocked === 1 ? 'is' : 'are'} at the final decision. Only the job’s decision owner (or their delegate) can move ${blocked === 1 ? 'that one' : 'those'}.`, code: 'decision_owner' }, { status: 403 });

  const ctx = await employerContext(session.id);
  const bookingUrl = await saveBookingUrl(session.id, b.bookingUrl, ctx.bookingUrl);
  if (bookingUrl === false) return NextResponse.json({ error: 'Booking link must start with https://', field: 'bookingUrl' }, { status: 400 });

  const email = b.email && typeof b.email.subject === 'string' && typeof b.email.body === 'string'
    ? { subject: b.email.subject.slice(0, 200), body: b.email.body.slice(0, 5000), sendAt: typeof b.email.sendAt === 'string' ? b.email.sendAt : null }
    : null;
  const result = await moveApplications({
    employerId: session.id, actorEmail: session.email, company: ctx.company, bookingUrl, ids, toStatus, email, batchKey,
    reason: exit.reason, note: exit.note, holdUntil: exit.holdUntil,
  });
  return NextResponse.json({ success: true, result });
}
