import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));

import { handleCandidates } from '@/lib/founder/assign-handle';
import { handleProblem } from '@/lib/founder/handle';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * What a founder types in onboarding and the profile forms must be what their public page (/founders/<handle>)
 * shows. Checked on 16 December 2026: new founders had no page address at all, edits took minutes to appear, and the
 * public profile editor accepted a "LinkedIn" link on any site.
 */
describe('a new founder gets a public page address without asking', () => {
  it('from their name, then numbered when taken', () => {
    expect(handleCandidates('Asha Rao', 3)).toEqual(['asha-rao', 'asha-rao-2', 'asha-rao-3']);
  });

  it('never an unusable or reserved address', () => {
    for (const name of ['', '!!', 'Al', 'admin', 'Founder', 'राम', 'x'.repeat(80), 'A--B  C']) {
      const list = handleCandidates(name, 12);
      expect(list.length, name).toBe(12);
      for (const h of list) expect(handleProblem(h), `${name} -> ${h}`).toBeNull();
      expect(new Set(list).size, name).toBe(12);
    }
    expect(handleCandidates('admin', 2)).toEqual(['founder-2', 'founder-3']);
  });

  it('is given when onboarding finishes and when the profile is saved, and never replaces an existing one', () => {
    expect(src('app/founder/onboarding/actions.ts')).toContain('const handle = await ensureFounderHandle(session.userId, name).catch(() => null);');
    expect(src('app/api/founder/profile/update/route.ts')).toContain('const handle = await ensureFounderHandle(session.userId, validated.name).catch(() => null);');
    const assign = src('lib/founder/assign-handle.ts');
    expect(assign).toContain('if (me.handle) return me.handle;');
    expect(assign).toContain('where: { id: founderId, handle: null }');
    // An address someone used before still redirects to them.
    expect(assign).toContain('prisma.founderHandleHistory.findUnique({ where: { handle: candidate }');
  });
});

describe('an edit shows on the public page straight away', () => {
  it('both saves drop the cached public page', () => {
    expect(src('app/founder/onboarding/actions.ts')).toContain('await forgetPublicFounder(handle).catch(() => {});');
    expect(src('app/api/founder/profile/update/route.ts')).toContain('await forgetPublicFounder(handle).catch(() => {});');
    expect(src('app/api/founder/public-profile/route.ts')).toContain('await forgetPublicFounder(handle, me.handle);');
  });
});

describe('every place that saves a founder\'s links uses the same rule', () => {
  it('the public profile editor too: LinkedIn, X and GitHub must be on their own sites', () => {
    const route = src('app/api/founder/public-profile/route.ts');
    expect(route).toContain("cleanSocialLink('linkedin', input.linkedin)");
    expect(route).toContain("cleanSocialLink('twitter', input.twitter)");
    expect(route).toContain("cleanSocialLink('github', input.github ?? '')");
    expect(route).toContain("linkedin: cleaned('linkedin'),");
    expect(route).not.toContain('linkedin: input.linkedin || null');
    expect(route).not.toMatch(/linkedin: link,|twitter: link,|github: link/);
  });

  it('the public page reads exactly the fields the forms write', () => {
    const page = src('lib/founder/public-profile.ts');
    for (const column of ['fu.name', 'fu.role', 'fu.company', 'fu."previousCompany"', 'fu.bio', 'fu.avatar', 'fu.linkedin', 'fu.twitter', 'fu.website']) {
      expect(page, column).toContain(column);
    }
  });
});

describe('the "previously at" line reads correctly', () => {
  it('the one place that asks for it asks for a company, because the public page prints "Previously at …"', () => {
    // Onboarding no longer asks (it is one screen now); the profile editor does, with the same words as the page.
    expect(src('app/founder/onboarding/OnboardingClient.tsx')).not.toContain('Previous role');
    expect(src('components/founder/PublicProfileEditor.tsx')).toContain('Previously at');
    expect(src('app/(public)/founders/[handle]/page.tsx')).toContain('Previously at {f.previousCompany}');
  });
});
