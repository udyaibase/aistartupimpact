import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('following a startup', () => {
  const lib = read('lib/startups/follow.ts');
  const route = read('app/api/startups/[id]/follow/route.ts');

  it('only an approved, live startup can be followed', () => {
    expect(lib).toMatch(/where: \{ slug, deletedAt: null, isApproved: true \}/);
  });

  it('a signed-in follow is recorded for the signed-in person only, with what they agreed to', () => {
    expect(route).toMatch(/followAsUser\(startup\.id, \{ id: user\.id, email: user\.email \}\)/);
    expect(route).not.toMatch(/body\.userId|body\.id\b/);
    expect(lib).toMatch(/consentText: FOLLOW_CONSENT, consentAt: now, confirmedAt: now/);
  });

  it('only a signed-in visitor can follow: signed out, the server refuses and nothing is stored', () => {
    const post = route.slice(route.indexOf('export async function POST'), route.indexOf('export async function PATCH'));
    expect(post).toMatch(/if \(!user\?\.id\) return NextResponse\.json\(\{ success: false, error: 'Please sign in to follow\.' \}, \{ status: 401 \}\);/);
    expect(post.indexOf("status: 401")).toBeLessThan(post.indexOf('followAsUser('));
    // No way to follow with just an email address any more.
    expect(route).not.toMatch(/followByEmail|body\?\.email\b|website/);
    expect(lib).not.toMatch(/followByEmail|source: 'EMAIL'|sendEmail/);
  });

  it('signed out, the button asks them to sign in, then follows for them when they come back', () => {
    const button = read('components/startups/FollowButton.tsx');
    expect(button).toMatch(/if \(!user\) \{ setPanel\(panel === 'signin' \? null : 'signin'\); return; \}/);
    expect(button).toMatch(/rememberIntent\(slug, kind\);\n\s+signIn\(window\.location\.pathname\);/);
    expect(button).toMatch(/if \(!takeIntent\(slug, kind\)\) return;/);
    // The reminder is for this startup only, used once, and goes stale.
    expect(button).toMatch(/if \(saved\?\.slug !== slug \|\| \(saved\.kind \?\? 'startup'\) !== kind\) return false;/);
    expect(button).toMatch(/localStorage\.removeItem\(INTENT_KEY\);/);
    expect(button).toMatch(/Date\.now\(\) - saved\.at < INTENT_MINUTES \* 60_000/);
    expect(button).not.toMatch(/type="email"/);
  });

  it('only confirmed, not-stopped follows count, and founders get numbers only', () => {
    expect(lib).toMatch(/ACTIVE_FOLLOW = \{ confirmedAt: \{ not: null \}, unsubscribedAt: null \}/);
    const counts = lib.slice(lib.indexOf('export async function followerCounts'), lib.indexOf('export const PUBLIC_FOLLOWER_MIN'));
    expect(counts).toMatch(/groupBy/);
    expect(counts).not.toMatch(/email|userId/);
    const analytics = read('app/founder/analytics/page.tsx');
    expect(analytics).toMatch(/followerCounts\(/);
    expect(analytics).not.toMatch(/startupFollow\.findMany/);
  });

  it('the email links are signed, and unfollowing from an email needs a button press, not just opening the link', () => {
    const stop = read('app/api/startups/follow/stop/route.ts');
    expect(stop).toMatch(/export async function POST/);
    expect(stop).not.toMatch(/export async function GET/);
    expect(stop).toMatch(/verifyStartupFollowToken\(/);
    expect(read('app/(public)/startups/unfollow/page.tsx')).toMatch(/robots: \{ index: false, follow: false \}/);
  });

  it('saving a startup now follows it, so the saved list and older callers keep working', () => {
    const saved = read('app/api/bookmarks/startups/route.ts');
    expect(saved).toMatch(/FROM "StartupFollow" f/);
    expect(saved).toMatch(/followAsUser\(/);
    expect(saved).toMatch(/unfollowAsUser\(/);
    expect(saved).not.toMatch(/INSERT INTO "SavedStartup"/);
    expect(read('app/api/bookmarks/check/route.ts')).toMatch(/FROM "StartupFollow" f/);
  });

  it('older saves were carried over without email consent', () => {
    const sql = read('../../packages/database/prisma/migrations/20261219090000_startup_follow/migration.sql');
    expect(sql).toMatch(/'SAVED', false,/);
    expect(sql).toMatch(/ON CONFLICT \("startupId", "email"\) DO NOTHING/);
    expect(sql).not.toMatch(/DROP|DELETE FROM/i);
  });

  it('follows are part of the person’s data export', () => {
    expect(read('app/api/user/export-data/route.ts')).toMatch(/followedStartups:/);
  });
});
