import { NextRequest, NextResponse } from 'next/server';
import { getOrganizerSession } from '@/lib/organizer-auth';
import { tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { listMyFeedback, sendFeedback } from '@/lib/portal-feedback';

export const dynamic = 'force-dynamic';

const signedOut = () => NextResponse.json({ success: false, error: 'Please sign in again.' }, { status: 401 });

/** Feedback and feature requests from the events portal: the organiser's own list, and sending a new one. */
export async function GET() {
  const session = await getOrganizerSession();
  if (!session) return signedOut();
  return listMyFeedback('ORGANIZER', { id: session.id, email: session.email, name: session.name });
}

export async function POST(request: NextRequest) {
  const session = await getOrganizerSession();
  if (!session) return signedOut();
  const limited = await tooMany(apiRateLimit, `portal-feedback:ORGANIZER:${session.id}`);
  if (limited) return limited;
  return sendFeedback(request, 'ORGANIZER', { id: session.id, email: session.email, name: session.name });
}
