import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

/**
 * A sign-in can only be ended (sign-out, "sign out everywhere", a password change) if it has a session record. So a
 * site cookie with no session id must never be accepted, anywhere the cookie opens something.
 */
describe('a site cookie with no session id is refused', () => {
  it('by the one check every website route makes', () => {
    const fn = read('lib/user-session.ts');
    const check = fn.slice(fn.indexOf('export async function verifyUserToken('), fn.indexOf('export async function verifyUserTokenSession('));
    expect(check).toMatch(/if \(!sessionId\) return null;/);
    // No "or there is no session id" escape left in the query.
    expect(check).not.toMatch(/IS NULL OR EXISTS/);
    expect(check).toMatch(/AND EXISTS \(\s*SELECT 1 FROM "WebUserSession" s WHERE s\.id = \$\{sessionId\} AND s\."webUserId" = u\.id AND s\."expiresAt" > NOW\(\)/);
  });

  it('by the check pages and most routes make (getUserSession), which also ties the session to the person', () => {
    const fn = read('lib/user-session.ts');
    const check = fn.slice(fn.indexOf('export async function getUserSession('), fn.indexOf('export async function isAuthenticated('));
    expect(check).toMatch(/if \(!sessionId\) return null;/);
    expect(check).not.toMatch(/if \(payload\.sessionId\) \{/);
    expect(check).toMatch(/WHERE id = \$\{sessionId\} AND "webUserId" = \$\{payload\.userId\} AND "expiresAt" > NOW\(\)/);
  });

  it('by the founder portal when it opens from the site sign-in', () => {
    const fn = read('lib/founder-auth.ts');
    expect(fn).toMatch(/const live = !!sessionId && !!\(await prisma\.webUserSession\.findFirst/);
    expect(fn).not.toMatch(/const live = !sessionId \|\|/);
  });

  it('by the organizer portal when it opens from the site sign-in', () => {
    const fn = read('lib/organizer-auth/index.ts');
    const part = fn.slice(fn.indexOf('export async function getOrganizerSessionFromUserToken'));
    expect(part.slice(0, 1400)).toMatch(/if \(!sessionId\) return null;\s+const live = await prisma\.webUserSession\.findFirst/);
  });

  it('and onboarding answers are saved only for a live sign-in, not just a validly signed cookie', () => {
    const fn = read('app/onboarding/actions.ts');
    expect(fn).toMatch(/const ids = await verifyUserToken\(token\);\s+if \(!ids\?\.sessionId\) return null;/);
    expect(fn).not.toMatch(/jwtVerify/);
  });
});

describe('changing the password signs every other device out', () => {
  it('everywhere the password is stored, keeping only the device that changed it', () => {
    const set = read('lib/auth/set-password.ts');
    expect(set).toMatch(/await endAccountSessions\(address, opts\);/);
    const end = read('lib/auth/sessions.ts');
    for (const table of ['WebUserSession', 'UnifiedSession', 'EventOrganizerSession', 'FounderSession']) expect(end).toContain(`DELETE FROM "${table}"`);
    expect(end).toMatch(/"sessionsValidAfter" = NOW\(\)/);
    expect(read('app/api/user/profile/password/route.ts')).toMatch(/setAccountPassword\(email, newHash, \{ keepWebSessionId: currentSessionId \}\)/);
  });
});
