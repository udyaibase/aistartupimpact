import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('following and contacting an event host', () => {
  beforeAll(() => { process.env.NEXTAUTH_SECRET ||= 'test-secret-for-host-follow'; });

  it('a link made for one purpose does not work for another, and a changed link is refused', async () => {
    const { hostFollowToken, verifyHostFollowToken, seriesFollowToken } = await import('@/lib/events/after-event');
    const confirm = hostFollowToken('abc123', 'confirm');
    expect(verifyHostFollowToken(confirm, 'confirm')).toBe('abc123');
    expect(verifyHostFollowToken(confirm, 'stop')).toBeNull();
    expect(verifyHostFollowToken(seriesFollowToken('abc123', 'confirm'), 'confirm')).toBeNull();
    expect(verifyHostFollowToken(`${confirm}x`, 'confirm')).toBeNull();
    expect(verifyHostFollowToken(null, 'confirm')).toBeNull();
  });

  it('following is double opt-in and never says whether an address already follows', () => {
    const route = src('app/api/events/[slug]/follow-host/route.ts');
    expect(route).toContain('checkRateLimit(authRateLimit, `host-follow:');
    expect(route).toContain('`host-follow-to:${email}`');
    expect(route).toContain('if (existing?.confirmedAt && !existing.unsubscribedAt) return NextResponse.json({ success: true });');
    expect(src('lib/events/host-follow.ts')).toContain("confirmedAt: { not: null }, unsubscribedAt: null");
  });

  it('a signed-in reader follows with one press, using only their own account address', () => {
    const route = src('app/api/events/[slug]/follow-host/route.ts');
    // The address comes from the session, never from the request, so nobody can follow on someone else's behalf.
    expect(route).toContain("const email = me ? me.email : String(body?.email ?? '')");
    // No confirmation email only when the address is already proven theirs.
    expect(route).toContain('("emailVerifiedAt" IS NOT NULL OR "passwordHash" IS NULL) AS proven');
    expect(route).toContain('if (me?.proven) {');
    // Unfollowing from the button needs a signed-in session.
    expect(route).toContain('if (me && body?.unfollow === true) {');
    const ui = src('app/(public)/events/[slug]/HostActions.tsx');
    expect(ui).toContain("{!user && open === 'follow' && (");
  });

  it('contacting the host never sends the host address to the browser, and is rate limited twice', () => {
    const route = src('app/api/events/[slug]/contact/route.ts');
    expect(route).toContain('checkRateLimit(strictRateLimit, `host-contact:');
    expect(route).toContain('`host-contact-from:${email}:${event.organizer.id}`');
    expect(route).not.toMatch(/NextResponse\.json\([^)]*organizer/);
    expect(src('lib/events/host-follow.ts')).toContain('to: host.email, replyTo: email');
    expect(src('app/(public)/events/[slug]/HostActions.tsx')).not.toContain('organizerEmail');
    // A signed-in reader writes under their own account name and address, not ones typed into the request.
    expect(route).toContain("String((me?.email || body?.email) ?? '')");
  });

  it('imported events and suspended hosts cannot be followed or written to', () => {
    const lib = src('lib/events/host-follow.ts');
    expect(lib).toContain('sourceUrl: null');
    expect(lib).toContain("event.organizer.status === 'SUSPENDED'");
    expect(src('app/(public)/events/[slug]/EventDetailClient.tsx')).toContain('const canReachHost = !isExternal && !!hostName');
  });

  it('events that existed before the feature are not announced, and each new one is announced once', () => {
    const sql = src('../../packages/database/prisma/migrations/20261222090000_host_follow/migration.sql');
    expect(sql).toContain('UPDATE "Event" SET "hostAnnouncedAt" = CURRENT_TIMESTAMP WHERE "hostAnnouncedAt" IS NULL');
    expect(src('lib/events/host-follow.ts')).toContain('where: { id: e.id, hostAnnouncedAt: null }, data: { hostAnnouncedAt: now }');
  });
});
