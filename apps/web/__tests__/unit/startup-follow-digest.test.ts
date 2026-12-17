import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));
vi.mock('@/lib/email/send', () => ({ sendEmailBatch: vi.fn(), sendEmail: vi.fn() }));
process.env.EMPLOYER_JWT_SECRET ||= 'test-secret-for-follow-digest';
process.env.NEXTAUTH_SECRET ||= 'test-secret-for-follow-digest';

import { followDigestEmail, newsSince, type DigestSection } from '@/lib/startups/follow-digest';
import { verifyStartupFollowToken } from '@/lib/events/after-event';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const DAY = 864e5;
const now = new Date('2026-12-17T04:30:00Z');
const section = (over: Partial<DigestSection> = {}): DigestSection => ({
  followId: 'follow_1', name: 'Acme AI', slug: 'acme-ai', more: 0,
  items: [{ kind: 'job', title: 'ML Engineer', href: '/jobs/ml-engineer', at: now }],
  ...over,
});

describe('weekly email to people who follow startups', () => {
  const lib = read('lib/startups/follow-digest.ts');
  const run = lib.slice(lib.indexOf('export async function runFollowDigest'));

  it('only goes to confirmed, not-stopped follows with emails on, of live startups', () => {
    expect(run).toMatch(/where: \{ \.\.\.ACTIVE_FOLLOW, emailUpdates: true, \.\.\.due, Startup: \{ deletedAt: null, isApproved: true \}/);
  });

  it('sends nothing to a person with no news, and does not move their clock', () => {
    expect(run).toMatch(/if \(!sections\.length\) \{ out\.quiet\+\+; continue; \}/);
    expect(run.indexOf('if (!sections.length)')).toBeLessThan(run.indexOf('updateMany'));
  });

  it('marks follows as sent before sending, so a second run does not send twice', () => {
    expect(run.indexOf('data: { lastSentAt: now }')).toBeLessThan(run.indexOf('sendEmailBatch('));
    expect(run).toMatch(/if \(!claimed\.count && !claimedTools\.count\) return null;/);
    expect(run).toMatch(/idempotencyKey: batchKey\(`startup-follow:/);
  });

  it('reads the list in steps and remembers where it stopped, so nobody at the end of a long list is left out', () => {
    // No fixed cap on how many follows one week can cover.
    expect(run).not.toMatch(/take: opts\.limit \?\? 20_000/);
    expect(run).toMatch(/orderBy: \{ id: 'asc' \}, take: PAGE/);
    expect(run).toMatch(/if \(overTime\(\)\) \{ await writeJobState\(STATE, state\); return \{ \.\.\.totals, done: false \}; \}/);
    // Only ids and dates are saved as the place, never an address.
    expect(run).toMatch(/state\.after = rows\[rows\.length - 1\]!\.id;/);
    // An email that was not accepted gives the follows their old date back, so the next run tries again.
    expect(run).toMatch(/if \(unsent\.length\) await restoreLastSent\(/);
    // More than one run that morning, each carrying on from the last.
    expect(read('vercel.json')).toMatch(/startup-follow-digest",\s+"schedule": "30,50 4-7 \* \* 4"/);
  });

  it('counts news only after the last email or the confirmation, and never more than two weeks back', () => {
    const sent = new Date(now.getTime() - 7 * DAY);
    expect(newsSince({ lastSentAt: sent, confirmedAt: new Date(0) }, now)).toEqual(sent);
    const confirmed = new Date(now.getTime() - 2 * DAY);
    expect(newsSince({ lastSentAt: null, confirmedAt: confirmed }, now)).toEqual(confirmed);
    expect(newsSince({ lastSentAt: new Date(now.getTime() - 90 * DAY), confirmedAt: null }, now)).toEqual(new Date(now.getTime() - 14 * DAY));
  });

  it('only uses what is public: published articles, open listings of a proven employer link, public milestones', () => {
    expect(lib).toMatch(/status: 'PUBLISHED', deletedAt: null, publishedAt: window/);
    expect(lib).toMatch(/\.\.\.publicListingWhere\(now\), isGeneral: false, showOnProfile: true/);
    expect(lib).toMatch(/PROVEN_CLAIM = \['DOMAIN_OTP', 'DNS_TXT', 'ADMIN', 'FOUNDER'\]/);
    expect(lib).toMatch(/status: 'ACTIVE', isPublic: true, createdAt: window/);
  });

  it('names the startup in the subject and escapes what founders typed', () => {
    const one = followDigestEmail([section({ name: 'Acme <b>AI</b>', items: [{ kind: 'post', title: '<script>x</script>', href: '/stories/x', at: now }] })]);
    expect(one.subject).toBe('Acme <b>AI</b>: 1 update this week');
    expect(one.html).not.toContain('<script>');
    expect(one.html).toContain('Acme &lt;b&gt;AI&lt;/b&gt;');
    const many = followDigestEmail([section(), section({ followId: 'follow_2', name: 'Beta', slug: 'beta' }), section({ followId: 'follow_3', name: 'Gamma', slug: 'gamma' })]);
    expect(many.subject).toBe('Acme AI and 2 more you follow have news');
    expect(followDigestEmail([section({ name: 'A\r\nBcc: x@y.z' })]).subject).not.toMatch(/[\r\n]/);
  });

  it('every email can unfollow each startup, stop everything, and carries one-click unsubscribe', () => {
    const e = followDigestEmail([section(), section({ followId: 'follow_2', name: 'Beta', slug: 'beta' })]);
    const stops = [...e.html.matchAll(/startups\/unfollow\?t=([^"&]+)/g)].map((m) => decodeURIComponent(m[1]));
    expect(stops.map((t) => verifyStartupFollowToken(t, 'stop'))).toEqual(['follow_1', 'follow_2']);
    const all = decodeURIComponent(e.html.match(/unfollow\?a=all&t=([^"]+)/)![1]);
    expect(verifyStartupFollowToken(all, 'stop-all')).toBe('follow_1');
    // A link for one purpose can't be used for another.
    expect(verifyStartupFollowToken(all, 'stop')).toBeNull();
    expect(verifyStartupFollowToken(stops[0], 'stop-all')).toBeNull();
    expect(e.headers['List-Unsubscribe']).toMatch(/^<https?:\/\/[^>]+\/api\/startups\/follow\/stop\?a=all&t=/);
    expect(e.headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
  });

  it('shows how many more there are instead of a long list', () => {
    const e = followDigestEmail([section({ more: 3 })]);
    expect(e.subject).toBe('Acme AI: 4 updates this week');
    expect(e.html).toContain('3 more on their page');
  });

  it('stop-all ends email-only follows, keeps the list of people with an account, and covers tools too', () => {
    const route = read('app/api/startups/follow/stop/route.ts');
    expect(route).toMatch(/const id = tool \? verifyToolFollowToken\(token, action\) : verifyStartupFollowToken\(token, action\);/);
    expect(route).toMatch(/where: \{ email, userId: null, unsubscribedAt: null \}, data: \{ unsubscribedAt: now, emailUpdates: false \}/);
    expect(route).toMatch(/where: \{ email, emailUpdates: true \}, data: \{ emailUpdates: false \}/);
    expect(route).toMatch(/prisma\.savedTool\.updateMany\(\{ where: \{ userId, emailUpdates: true \}, data: \{ emailUpdates: false \} \}\)/);
    expect(route).not.toMatch(/export async function GET/);
  });

  it('the job is scheduled, protected by the cron secret, and watched', () => {
    const cron = read('app/api/admin/startup-follow-digest/route.ts');
    expect(cron).toMatch(/authorization'\) !== `Bearer \$\{cronSecret\}`/);
    expect(cron).toMatch(/trackCronRoute\('startup-follow-digest'/);
    expect(read('vercel.json')).toContain('/api/admin/startup-follow-digest');
    expect(read('../../packages/database/ops.ts')).toContain("'startup-follow-digest'");
  });

  it('turning emails on in the list is recorded as a yes, for the signed-in person only, and starts from now', () => {
    const follow = read('lib/startups/follow.ts');
    const fn = follow.slice(follow.indexOf('export async function setEmailUpdatesAsUser'), follow.indexOf('const esc'));
    expect(fn).toMatch(/userId: user\.id, \.\.\.ACTIVE_FOLLOW/);
    expect(fn).toMatch(/emailUpdates: true, consentText: FOLLOW_CONSENT, consentAt: now, lastSentAt: now/);
    const route = read('app/api/bookmarks/startups/route.ts');
    expect(route).toMatch(/setEmailUpdatesAsUser\(\{ id: session\.id \}, body\.emailUpdates, only\)/);
    expect(route).not.toMatch(/body\.userId/);
  });
});

describe('one-click unsubscribe from the mail app', () => {
  it('the stop link is let through without an Origin, since the signed link is the proof', () => {
    const mw = readFileSync(join(process.cwd(), 'middleware.ts'), 'utf8');
    expect(mw).toMatch(/pathname === '\/api\/startups\/follow\/stop' \|\|[^\n]*searchParams\.has\('t'\)/);
  });
});
