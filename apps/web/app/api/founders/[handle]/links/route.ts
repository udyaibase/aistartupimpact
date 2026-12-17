import { NextRequest, NextResponse } from 'next/server';
import { getUnifiedSession } from '@/lib/unified-auth';
import { getUserSession } from '@/lib/user-session';
import { getEmployerSession } from '@/lib/employer-auth';
import { getOrganizerSession } from '@/lib/organizer-auth';
import { apiRateLimit } from '@/lib/rate-limit';
import { getPublicFounder } from '@/lib/founder/public-profile';
import { toHandle } from '@/lib/founder/handle';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };

/**
 * A founder's own links (LinkedIn, X, GitHub, website), for signed-in members only.
 *
 * They are deliberately not in the public page: anything in that page can be collected by a script in bulk. Here
 * each request needs a real account and is rate limited per account, so the links can be seen by a person but not
 * harvested. Email and phone are never returned by anything: the site does not publish them.
 */
export async function GET(_request: NextRequest, ctx: { params: Promise<{ handle: string }> }) {
  // A member is anyone signed in anywhere on the site: a plain website account, a founder or organizer workspace,
  // or the hiring portal. (A plain website account has its own session, separate from the workspace one.)
  const [user, site, employer, organizer] = await Promise.all([
    getUserSession().catch(() => null),
    getUnifiedSession().catch(() => null),
    getEmployerSession().catch(() => null),
    getOrganizerSession().catch(() => null),
  ]);
  const memberId = user?.id ?? site?.id ?? (employer as { id?: string } | null)?.id ?? (organizer as { id?: string } | null)?.id ?? null;
  if (!memberId) return NextResponse.json({ success: false, error: 'Sign in to see these links.' }, { status: 401, headers: PRIVATE });

  if (apiRateLimit) {
    const { success } = await apiRateLimit.limit(`founder-links:${memberId}`);
    if (!success) return NextResponse.json({ success: false, error: 'Too many requests. Try again in a minute.' }, { status: 429, headers: PRIVATE });
  }

  const { handle } = await ctx.params;
  const f = await getPublicFounder(toHandle(handle));
  if (!f) return NextResponse.json({ success: false, error: 'Not found.' }, { status: 404, headers: PRIVATE });

  const links = [
    f.linkedin && { key: 'linkedin', label: 'LinkedIn', href: f.linkedin },
    f.twitter && { key: 'x', label: 'X', href: f.twitter },
    f.github && { key: 'github', label: 'GitHub', href: f.github },
    f.website && { key: 'website', label: 'Website', href: f.website },
  ].filter(Boolean);
  return NextResponse.json({ success: true, links }, { headers: PRIVATE });
}
