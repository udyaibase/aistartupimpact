import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const page = src('app/(public)/founders/[handle]/page.tsx');
const route = src('app/api/founders/[handle]/links/route.ts');
const links = src('components/founder/FounderLinks.tsx');
const wall = src('components/auth/BrowseSignupPrompt.tsx');

/**
 * Founder profiles are protected against bulk collection (16 December 2026): a signed-out visitor meets the
 * sign-up card at once, and a founder's LinkedIn, X, GitHub and website links are not in the page at all. They are
 * given by a separate request to signed-in members only.
 */
describe('a founder’s links are never in the public page', () => {
  it('the page renders no link address and passes none to the browser', () => {
    // Only "are there links?" is worked out on the server; the addresses are never written into the page.
    expect(page).toContain('const hasLinks = !!(f.linkedin || f.twitter || f.github || f.website);');
    expect(page).not.toMatch(/href=\{(l\.href|f\.(linkedin|twitter|github|website))\}/);
    expect(page).not.toMatch(/(links|founder|profile)=\{f\}/);
    expect(page).toContain('<FounderLinks handle={f.handle} firstName={firstName} variant="icons" />');
  });

  it('the search-engine data for the person carries no profile links either', () => {
    expect(page).not.toContain('[f.linkedin, f.twitter, f.github, f.website]');
    expect(page).not.toMatch(/sameAs\.length/);
  });

  it('the links request needs a signed-in member, is rate limited per account, and is never cached or indexed', () => {
    // Every kind of sign-in counts: a plain website account first, then the workspaces and the hiring portal.
    expect(route).toContain('getUserSession()');
    expect(route).toContain('getUnifiedSession()');
    expect(route).toContain('getEmployerSession()');
    expect(route).toContain("if (!memberId) return NextResponse.json({ success: false, error: 'Sign in to see these links.' }, { status: 401, headers: PRIVATE });");
    expect(route).toContain('apiRateLimit.limit(`founder-links:${memberId}`)');
    expect(route).toContain("'Cache-Control': 'private, no-store'");
    expect(route).toContain("'X-Robots-Tag': 'noindex, nofollow'");
    // The member check comes before the founder is even looked up.
    expect(route.indexOf('if (!memberId)')).toBeLessThan(route.indexOf('getPublicFounder('));
  });

  it('email and phone are not returned by anything', () => {
    expect(route).not.toMatch(/f\.email|f\.phone|contactEmail/);
    expect(src('lib/founder/public-profile.ts')).not.toMatch(/fu\.email|fu\.phone/);
  });

  it('a signed-out visitor is told the links are for members, and sees none', () => {
    expect(links).toContain('links are shown to signed-in members only.');
    expect(links).toContain("r.ok ? { status: 'ready' as const");
  });
});

describe('founder profiles sit behind the sign-up wall', () => {
  it('the wall is on the founder page and covers founders', () => {
    expect(page).toContain('<BrowseSignupPrompt kind="founder" />');
    expect(wall).toContain("type Kind = 'tool' | 'startup' | 'founder' | 'job' | 'event';");
    expect(wall).toContain("founder: { href: '/founders', things: 'founder profiles' }");
  });

  it('closing the wall never shows the profile, and signed-in members never see the wall', () => {
    expect(wall).toContain('if (cameFromHere) router.back(); else router.push(listHref);');
    expect(wall).toContain('if (signedIn || CRAWLER.test(navigator.userAgent)) { setVisitor(false); return; }');
  });
});
