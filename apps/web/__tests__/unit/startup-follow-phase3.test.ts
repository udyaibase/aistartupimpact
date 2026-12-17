import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));
vi.mock('@/lib/email/send', () => ({ sendEmail: vi.fn() }));
vi.mock('@/lib/cache', () => ({ cached: vi.fn() }));
vi.mock('@/lib/founder/notify', () => ({ notifyFounder: vi.fn() }));

import { FOLLOWER_MILESTONES, PUBLIC_FOLLOWER_MIN, milestoneReached } from '@/lib/startups/follow';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const lib = read('lib/startups/follow.ts');

describe('follower count in public', () => {
  it('is shown only from 10 followers, and the server decides, not the page', () => {
    expect(PUBLIC_FOLLOWER_MIN).toBe(10);
    expect(lib).toMatch(/return n >= PUBLIC_FOLLOWER_MIN \? n : null;/);
    const route = read('app/api/startups/[id]/follow/route.ts');
    expect(route).toMatch(/publicFollowerCount\(startup\.id\)/);
    const button = read('components/startups/FollowButton.tsx');
    expect(button).toMatch(/typeof d\.followers === 'number' \? d\.followers : null/);
    expect(button).toMatch(/followers !== null &&/);
  });

  it('counts only confirmed, not-stopped follows', () => {
    const fn = lib.slice(lib.indexOf('export async function publicFollowerCount'), lib.indexOf('export async function emailReach'));
    expect(fn).toMatch(/where: \{ startupId, \.\.\.ACTIVE_FOLLOW \}/);
  });
});

describe('who a post reaches, in the founder editor', () => {
  it('is a number per startup of followers with emails on, never a list of people', () => {
    const fn = lib.slice(lib.indexOf('export async function emailReach'), lib.indexOf('export const FOLLOWER_MILESTONES'));
    expect(fn).toMatch(/\.\.\.ACTIVE_FOLLOW, emailUpdates: true/);
    expect(fn).toMatch(/groupBy/);
    expect(fn).not.toMatch(/email:|userId|findMany/);
    expect(read('app/api/founder/content/route.ts')).toMatch(/followerReach: reach\[s\.id\] \?\? 0/);
  });

  it('shows nothing at zero, and both editors show it', () => {
    expect(read('components/founder/FollowerReach.tsx')).toMatch(/if \(!count \|\| count < 1\) return null;/);
    expect(read('components/founder/ContentSubmissionForm.tsx')).toMatch(/<FollowerReach count=/);
    expect(read('components/founder/StoryEditor.tsx')).toMatch(/<FollowerReach count=/);
  });
});

describe('follower milestones for founders', () => {
  it('picks the highest milestone reached', () => {
    expect(milestoneReached(9)).toBeNull();
    expect(milestoneReached(10)).toBe(10);
    expect(milestoneReached(24)).toBe(10);
    expect(milestoneReached(25)).toBe(25);
    expect(milestoneReached(1200)).toBe(1000);
    expect(FOLLOWER_MILESTONES[0]).toBe(PUBLIC_FOLLOWER_MIN);
  });

  it('tells the owner once per startup and milestone, with a number only, and never breaks a follow', () => {
    const fn = lib.slice(lib.indexOf('export async function noteFollowerMilestone'));
    expect(fn).toMatch(/where: \{ userId: startup\.ownerId, type: 'follower_milestone', link \}/);
    expect(fn).toMatch(/if \(told\) return;/);
    expect(fn).toMatch(/\} catch \(err\) \{/);
    // Reads counts and the startup's owner only: no follower's address or id is looked at.
    expect(fn).not.toMatch(/email:|userId: true|findMany/);
  });

  it('is checked after every follow', () => {
    expect(lib).toMatch(/\.then\(async \(follow\) => \{ await noteFollowerMilestone\(startupId\); return follow; \}\)/);
  });
});
