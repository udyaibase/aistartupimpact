import { NextRequest, NextResponse } from 'next/server';
import { isSection, refreshPaths, refreshSections, type Section } from '@/lib/revalidate';
import { internalAuthorized } from '@/lib/internal-auth';
import { invalidateCache } from '@/lib/cache';
import { FUNDING_ROUNDS_KEY } from '@/lib/funding/rounds';
import { markSettingsChanged } from '@/lib/settings-fresh';
import { wakeJobs } from '@/lib/ops/job-rest';

export const dynamic = 'force-dynamic';

/**
 * Called by the admin app after it changes public content: { sections?: Section[], paths?: string[] }.
 * Authorised with INTERNAL_API_SECRET (lib/internal-auth.ts). Fails closed without it.
 */
export async function POST(request: NextRequest) {
  if (!internalAuthorized(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const sections: Section[] = Array.isArray(body.sections) ? body.sections.filter(isSection).slice(0, 20) : [];
  const paths: string[] = Array.isArray(body.paths)
    ? body.paths.filter((p: unknown): p is string => typeof p === 'string' && /^\/[\w\-./]*$/.test(p) && p.length <= 300).slice(0, 50)
    : [];
  if (!sections.length && !paths.length) return NextResponse.json({ error: 'Nothing to refresh.' }, { status: 400 });

  // Funding pages read one cached round list; drop it so the refreshed pages show the change (rounds are edited
  // from the funding screens and from startup edits).
  if (sections.some((s) => s === 'funding' || s === 'startups' || s === 'all')) await invalidateCache(FUNDING_ROUNDS_KEY);
  // "all" is what the admin sends after saving site settings or branding: drop the values servers keep in memory
  // first, so the pages rebuilt next use the new ones.
  if (sections.includes('all')) await markSettingsChanged();
  // An event changed in the admin may need certificates or a follow-up sooner than the resting job expects.
  if (sections.some((s) => s === 'events' || s === 'all')) await wakeJobs('event-follow-ups');
  refreshSections(sections);
  refreshPaths(paths);
  return NextResponse.json({ revalidated: true, sections, paths: paths.length });
}
