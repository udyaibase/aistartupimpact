import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { inviteGateDomain } from '@/lib/founder/cofounder-invite';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * An invited co-founder does not start from zero (16 December 2026): the company gate opens by itself when
 * their confirmed email is on the startup's verified domain, and the welcome screen knows the startup's name.
 * It is the gate's own rule (a working email on the company domain), never a wider one.
 */
describe('an invited co-founder skips what is already known', () => {
  it('opens the gate only for an email on the startup’s verified domain', () => {
    const invite = { startupName: 'Acme AI', domain: 'acme.ai' };
    expect(inviteGateDomain(invite, 'ravi@acme.ai')).toBe('acme.ai');
    expect(inviteGateDomain(invite, 'ravi@gmail.com')).toBeNull();
    expect(inviteGateDomain(invite, 'ravi@acme.ai.evil.com')).toBeNull();
    // A startup that is not verified proves nothing.
    expect(inviteGateDomain({ startupName: 'Acme AI', domain: null }, 'ravi@acme.ai')).toBeNull();
    expect(inviteGateDomain(null, 'ravi@acme.ai')).toBeNull();
  });

  it('the invite must be open, sent by the current owner, and the domain comes only from a verified startup', () => {
    const lib = src('lib/founder/cofounder-invite.ts');
    expect(lib).toContain("status: 'PENDING', expiresAt: { gt: now }, Startup: { deletedAt: null }");
    expect(lib).toContain('if (!link || link.Startup.ownerId !== link.invitedById) return null;');
    expect(lib).toContain('link.Startup.isVerified ? (link.Startup.verifiedDomain ?? null) : null');
  });

  it('the gate still runs its own checks before opening', () => {
    const gate = src('app/founder/verify/page.tsx');
    expect(gate).toContain('checked.ok && !(await workEmailProblem(session.email, checked.domain)) && (await founderAlreadyOwnsEmail(session.userId, session.email))');
    expect(gate).toContain("grantFounderAccess(session.userId, checked.domain, { method: 'EMAIL', email: session.email })");
  });

  it('the welcome screen fills in the startup name from the invite', () => {
    expect(src('app/founder/onboarding/page.tsx')).toContain('company: profile.company || invite?.startupName || null');
  });
});

describe('after confirming', () => {
  it('the co-founder sees that it worked and what to do next, not "this link is closed"', () => {
    expect(src('app/founder/startups/cofounder-actions.ts')).toContain("if (link.status === 'ACCEPTED' && link.founderId === session.userId) return { state: 'accepted' as const, startupName: link.Startup.name };");
    const page = src('app/founder/cofounder/[token]/page.tsx');
    expect(page).toContain("if (t.state === 'accepted')");
    expect(page).toContain('Complete your founder page');
  });
});
