import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '../../../..');
const src = (p: string) => readFileSync(join(root, p), 'utf8');

/** Found in the full review before committing (17 December 2026). Each test names what it keeps fixed. */
describe('security', () => {
  it('a probe alert at sign-up is throttled by network address, not by the email the caller typed', () => {
    expect(src('apps/web/lib/security/probe-watch.ts')).toContain('`probe:${(clip(opts.throttleBy, 120) || who).toLowerCase()}`');
    for (const f of ['apps/web/app/api/auth/signup/route.ts', 'apps/web/app/api/user/auth/signup/route.ts']) expect(src(f), f).toMatch(/watchForProbe\(\{[^\n]*throttleBy: `ip:\$\{/);
  });

  it('every one-click unsubscribe address in an email is let through the request guard', () => {
    const mw = src('apps/web/middleware.ts');
    for (const p of ['/api/events/host-follow/stop', '/api/startups/follow/stop', '/api/jobs/notify/unsubscribe', '/api/jobs/alerts/unsubscribe', '/api/events/stop-emails']) {
      expect(mw, p).toContain(`pathname === '${p}'`);
    }
  });

  it('one-click unsubscribes are not held to the sign-in limit of 5 per 15 minutes', () => {
    const r = src('apps/web/app/api/startups/follow/stop/route.ts');
    expect(r).not.toContain('authRateLimit');
    expect(r).toContain('checkRateLimit(apiRateLimit, `startup-follow-stop:');
  });

  it('the startup search has a rate limit like the other searches', () => {
    expect(src('apps/web/app/api/startups/search/route.ts')).toContain('checkRateLimit(apiRateLimit, `startups-search:${getClientIdentifier(req)}`)');
  });
});

describe('privacy: erasing a founder', () => {
  const e = src('packages/database/founder-erasure.ts');
  it('also clears portal feedback, lead forms and invites sent to their address', () => {
    expect(e).toContain('tx.portalFeedback.updateMany({');
    expect(e).toContain('tx.lead.deleteMany({ where: { email } })');
    expect(e).toContain('{ toEmail: email }');
  });
});

describe('newsletter sending', () => {
  const n = src('apps/admin/lib/newsletter-send.ts');
  it('a run that broke is never marked as sent, and a missing list of readers is made on the next run', () => {
    expect(n).toContain("const status = stopped === 'errors' ? 'FAILED' : left === 0 ? 'SENT'");
    expect(n).toContain('if (campaign.first || empty) await store.snapshot(campaignId);');
  });
});

describe('database', () => {
  it('events that were drafts when host follow was added are announced when they are published', () => {
    const m = src('packages/database/prisma/migrations/20261231090000_host_follow_drafts/migration.sql');
    expect(m).toMatch(/SET "hostAnnouncedAt" = NULL[\s\S]*status IN \('DRAFT', 'PENDING_REVIEW'\)[\s\S]*"publishedAt" IS NULL/);
  });
  it('the hand-made attendee list index is declared in the schema', () => {
    expect(src('packages/database/prisma/schema.prisma')).toContain('@@index([eventId, status, registeredAt])');
  });
});

describe('speed', () => {
  it('a page and its title share one load of the same data', () => {
    expect(src('apps/web/lib/startups/hub.ts')).toContain('export const getStartupsHub = cache(loadStartupsHub);');
    expect(src('apps/web/app/(public)/events/[slug]/page.tsx')).toContain('const getEvent = cache(loadEvent);');
    expect(src('apps/web/lib/founder/public-profile.ts')).toContain('export const getPublicFounder = cache(loadPublicFounder);');
  });
});

describe('deploying', () => {
  // 17 December 2026: the Vercel build stopped at /founders because its database did not have the new tables yet.
  it('the founders list is built empty, not as a failed build, when the database cannot answer during a build', () => {
    const list = src('apps/web/app/(public)/founders/FoundersList.tsx');
    expect(list).toContain(".catch(buildFallback({ founders: [], total: 0, cities: [] }, 'founders list'))");
  });
});
