import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));
vi.mock('@/lib/email/send', () => ({ sendEmailBatch: vi.fn(), sendEmail: vi.fn() }));
vi.mock('@/lib/cache', () => ({ cached: vi.fn() }));
vi.mock('@/lib/founder/notify', () => ({ notifyFounder: vi.fn() }));
process.env.EMPLOYER_JWT_SECRET ||= 'test-secret-for-tool-follow';
process.env.NEXTAUTH_SECRET ||= 'test-secret-for-tool-follow';

import { followDigestEmail, type DigestSection } from '@/lib/startups/follow-digest';
import { verifyStartupFollowToken, verifyToolFollowToken } from '@/lib/events/after-event';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const now = new Date('2026-12-17T04:30:00Z');
const toolSection = (over: Partial<DigestSection> = {}): DigestSection => ({
  followId: 'saved_1', name: 'TestGenie', slug: 'testgenie', more: 0, tool: true,
  items: [{ kind: 'news', title: 'TestGenie adds Python support', href: '/news/testgenie-python', at: now }],
  ...over,
});

describe('following an AI tool', () => {
  const lib = read('lib/tools/follow.ts');
  const route = read('app/api/tools/[id]/follow/route.ts');

  it('only a signed-in visitor can follow, and only an approved, live tool', () => {
    const post = route.slice(route.indexOf('export async function POST'), route.indexOf('export async function PATCH'));
    expect(post).toMatch(/if \(!user\?\.id\) return NextResponse\.json\(\{ success: false, error: 'Please sign in to follow\.' \}, \{ status: 401 \}\);/);
    expect(post.indexOf('status: 401')).toBeLessThan(post.indexOf('followToolAsUser('));
    expect(lib).toMatch(/where: \{ slug, deletedAt: null, status: 'APPROVED' \}/);
    expect(route).not.toMatch(/body\.userId/);
  });

  it('pressing Follow is a recorded yes to the email, and news counts from then', () => {
    expect(lib.match(/emailUpdates: true, consentText: TOOL_FOLLOW_CONSENT, consentAt: now, lastSentAt: now/g)?.length).toBe(3);
  });

  it('existing saves keep emails off: the migration only adds columns, with the email setting defaulting to off', () => {
    const sql = read('../../packages/database/prisma/migrations/20261220090000_tool_follow/migration.sql');
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS "emailUpdates" BOOLEAN NOT NULL DEFAULT false/);
    expect(sql).not.toMatch(/DROP|DELETE|UPDATE /i);
    // The bookmark on a tool card still saves without asking about email.
    expect(read('app/api/bookmarks/tools/route.ts')).toMatch(/INSERT INTO "SavedTool" \(id, "userId", "toolSlug", "createdAt"\)/);
  });

  it('the tool page has Follow in place of Save, using the same button as startups', () => {
    const page = read('app/(public)/tools/[slug]/page.tsx');
    expect(page).toMatch(/<FollowButton kind="tool" slug=\{tool\.slug\} name=\{tool\.name\} \/>/);
    expect(page).not.toMatch(/BookmarkButton/);
    expect(read('components/startups/FollowButton.tsx')).toMatch(/`\/api\/\$\{kind === 'tool' \? 'tools' : 'startups'\}\/\$\{encodeURIComponent\(slug\)\}\/follow`/);
  });

  it('the public follower count is hidden under 10, as for startups', () => {
    expect(lib).toMatch(/return n >= PUBLIC_FOLLOWER_MIN \? n : null;/);
  });
});

describe('followed tools in the weekly email', () => {
  const digest = read('lib/startups/follow-digest.ts');

  it('only tools followed with emails on, that are live, are included, and they are marked sent before sending', () => {
    const run = digest.slice(digest.indexOf('export async function runFollowDigest'));
    expect(run).toMatch(/where: \{ emailUpdates: true, \.\.\.due, AiTool: \{ deletedAt: null, status: 'APPROVED' \}/);
    expect(run.indexOf('prisma.savedTool.updateMany')).toBeLessThan(run.indexOf('sendEmailBatch('));
  });

  it('tool news is published articles about the tool or tagging it', () => {
    const fn = digest.slice(digest.indexOf('export async function newsForTools'), digest.indexOf('/** Everything public that happened'));
    expect(fn).toMatch(/status: 'PUBLISHED', deletedAt: null, publishedAt: \{ gt: since, lte: now \}/);
    expect(fn).toMatch(/OR: \[\{ toolId: \{ in: toolIds \} \}, \{ ToolMentions: \{ some: \{ toolId: \{ in: toolIds \} \} \} \}\]/);
  });

  it('a tool section links to the tool page, and its unfollow and stop-all links are signed for tools only', () => {
    const e = followDigestEmail([toolSection()]);
    expect(e.subject).toBe('TestGenie: 1 update this week');
    expect(e.html).toContain('/tools/testgenie?utm_source=startup_follow');
    expect(e.html).toContain('News about the AI tools you follow');
    const stop = decodeURIComponent(e.html.match(/unfollow\?k=tool&t=([^"&]+)/)![1]);
    expect(verifyToolFollowToken(stop, 'stop')).toBe('saved_1');
    // A tool link can't be used as a startup link, or for another purpose.
    expect(verifyStartupFollowToken(stop, 'stop')).toBeNull();
    expect(verifyToolFollowToken(stop, 'stop-all')).toBeNull();
    const all = decodeURIComponent(e.html.match(/unfollow\?k=tool&a=all&t=([^"]+)/)![1]);
    expect(verifyToolFollowToken(all, 'stop-all')).toBe('saved_1');
    expect(e.headers['List-Unsubscribe']).toMatch(/\/api\/startups\/follow\/stop\?k=tool&a=all&t=/);
  });

  it('startups and tools share one email', () => {
    const startup: DigestSection = { followId: 'follow_1', name: 'Acme AI', slug: 'acme-ai', more: 0, items: [{ kind: 'job', title: 'ML Engineer', href: '/jobs/ml', at: now }] };
    const e = followDigestEmail([startup, toolSection()]);
    expect(e.html).toContain('News from the startups and AI tools you follow');
    expect(e.html).toContain('/startups/acme-ai?');
    expect(e.html).toContain('/tools/testgenie?');
  });

  it('unfollowing a tool from an email removes it, by a button press and not by opening the link', () => {
    const stop = read('app/api/startups/follow/stop/route.ts');
    expect(stop).toMatch(/if \(saved\) await unfollowToolAsUser\(saved\.toolSlug, saved\.userId\);/);
    expect(stop).not.toMatch(/export async function GET/);
  });
});
