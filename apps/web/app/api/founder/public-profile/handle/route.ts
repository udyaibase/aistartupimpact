import { NextRequest, NextResponse } from 'next/server';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { handleProblem, toHandle } from '@/lib/founder/handle';
import { handleIsTaken } from '@/lib/founder/assign-handle';

export const dynamic = 'force-dynamic';

/**
 * Is this profile address free? Asked while the founder types, so they know before pressing Save.
 * Signed-in founders only, and rate limited. It answers yes or no and never says who has an address.
 * Saving checks again: this answer is a hint, the database's unique rule is the judge.
 */
export async function POST(request: NextRequest) {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const { userId } = guard.session;
  const limited = await tooMany(apiRateLimit, `founder-handle-check:${userId}`);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const handle = toHandle(typeof body?.handle === 'string' ? body.handle.slice(0, 80) : '');
  const problem = handleProblem(handle);
  if (problem) return NextResponse.json({ success: true, handle, available: false, reason: problem });
  const taken = await handleIsTaken(handle, userId);
  return NextResponse.json({ success: true, handle, available: !taken, ...(taken ? { reason: 'That profile address is taken. Try another.' } : {}) });
}
