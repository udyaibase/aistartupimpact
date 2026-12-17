import { NextRequest } from 'next/server';
import { employerApi } from '@/lib/employer/api-session';
import { tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { listMyFeedback, sendFeedback } from '@/lib/portal-feedback';

export const dynamic = 'force-dynamic';

/**
 * Feedback and feature requests from the hiring portal. It belongs to the company account, so everyone on the
 * team sees what the company has sent; the name on each one is the person who wrote it.
 */
export async function GET() {
  const guard = await employerApi();
  if (guard.error) return guard.error;
  const s = guard.session;
  return listMyFeedback('EMPLOYER', { id: s.id, email: s.email, name: s.memberName || s.companyName });
}

export async function POST(request: NextRequest) {
  const guard = await employerApi();
  if (guard.error) return guard.error;
  const s = guard.session;
  const limited = await tooMany(apiRateLimit, `portal-feedback:EMPLOYER:${s.id}`);
  if (limited) return limited;
  const name = s.memberName ? `${s.memberName} (${s.companyName})` : s.companyName;
  return sendFeedback(request, 'EMPLOYER', { id: s.id, email: s.email, name });
}
