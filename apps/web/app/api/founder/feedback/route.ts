import { NextRequest } from 'next/server';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { listMyFeedback, sendFeedback } from '@/lib/portal-feedback';

export const dynamic = 'force-dynamic';

/** Feedback and feature requests from the founder portal: the founder's own list, and sending a new one. */
export async function GET() {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  return listMyFeedback('FOUNDER', { id: guard.session.userId, email: guard.session.email, name: guard.session.name });
}

export async function POST(request: NextRequest) {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const limited = await tooMany(apiRateLimit, `portal-feedback:FOUNDER:${guard.session.userId}`);
  if (limited) return limited;
  return sendFeedback(request, 'FOUNDER', { id: guard.session.userId, email: guard.session.email, name: guard.session.name });
}
