import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { STALE_AFTER_DAYS, missingFromFounder, missingFromStartup, profileStrength } from '@/lib/founder/profile-strength';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

const fullStartup = { slug: 'acme-ai', logoUrl: 'https://media.udyaibase.com/logos/a.png', description: 'x'.repeat(120), foundersData: [{ name: 'Asha' }], linkedinUrl: 'https://linkedin.com/company/acme', headquartersCity: 'Pune' };
const fullFounder = { avatar: 'https://media.udyaibase.com/a.png', bio: 'Builder.', linkedin: 'https://linkedin.com/in/asha', headline: 'Building Acme', city: 'Pune', expertise: ['NLP'], openTo: ['mentoring'] };

/**
 * The dashboard's "Profile strength" card and the reminder emails read the same list of what is missing
 * (16 December 2026), so a founder is never told two different things.
 */
describe('what a profile is missing', () => {
  it('a complete pair is 100% with nothing to do', () => {
    const s = profileStrength(fullFounder, fullStartup);
    expect(s.percent).toBe(100);
    expect(s.missing).toEqual([]);
    expect(s.total).toBe(12);
  });

  it('names each gap in words, for both the startup and the founder', () => {
    expect(missingFromStartup({ ...fullStartup, logoUrl: null, description: 'short', foundersData: [], linkedinUrl: null, headquartersCity: null }))
      .toEqual(['a logo', 'a full description', 'your founders', 'your LinkedIn page', 'your city']);
    // Every field the public founder page shows is asked for, not only the first three.
    expect(missingFromFounder({ avatar: null, bio: '  ', linkedin: null }))
      .toEqual(['a photo', 'a headline', 'a short bio', 'your city', 'your expertise', 'your LinkedIn', 'your “open to” choices']);
  });

  it('counts both profiles together, and links each gap to the page that fixes it', () => {
    const s = profileStrength({ ...fullFounder, avatar: null, bio: null }, { ...fullStartup, headquartersCity: null });
    expect(s.done).toBe(9);
    expect(s.percent).toBe(75);
    expect(s.missing.map((i) => [i.key, i.href])).toEqual([
      ['startup-city', '/founder/startups/acme-ai'],
      ['founder-photo', '/founder/profile'],
      ['founder-bio', '/founder/profile'],
    ]);
  });

  it('sends every founder item to the profile page, whose first tab is the founder page', () => {
    for (const i of profileStrength({ avatar: null, bio: null, linkedin: null }, null).items) expect(i.href, i.key).toBe('/founder/profile');
    const tabs = src('components/profile/ProfileContent.tsx');
    // The founder page opens by default and holds the photo; the site account is named "Account".
    expect(tabs).toContain("const home: Tab = publicPage ? 'public' : 'overview';");
    expect(tabs).toContain("{ key: 'public' as Tab, label: 'Founder page' }, { key: 'overview' as Tab, label: 'Account' }");
    expect(tabs).toContain('The bio and links here are not shown on your founder page.');
  });

  it('without a startup only the founder’s own items count', () => {
    expect(profileStrength({ avatar: null, bio: null, linkedin: null }, null).total).toBe(7);
  });

  it('no benefit line promises a number', () => {
    for (const item of profileStrength({ avatar: null, bio: null, linkedin: null }, { ...fullStartup, logoUrl: null }).items) {
      expect(item.benefit, item.key).not.toMatch(/\d/);
      expect(item.benefit.length, item.key).toBeLessThan(70);
    }
  });
});

describe('the dashboard uses it', () => {
  const page = src('app/founder/dashboard/page.tsx');
  const nudges = src('components/founder/DashboardNudges.tsx');

  it('shows the card only when something is missing, from the shared list', () => {
    expect(page).toContain('headline: me?.headline, city: me?.city, expertise: me?.expertise, openTo: me?.openTo }, mainStartup)');
    expect(page).toContain('{strength && strength.missing.length > 0 && (');
  });

  it('asks "still current?" only after a long quiet spell', () => {
    expect(STALE_AFTER_DAYS).toBe(90);
    expect(page).toContain('mainStartup && staleDays >= STALE_AFTER_DAYS');
    expect(nudges).toContain('Yes, it’s current');
  });

  it('introduces hiring and events only to a verified startup that is not using them yet', () => {
    expect(page).toContain("showHiring={canHost && Number(mainStartup?.openJobs ?? 0) === 0}");
    expect(page).toContain("showEvents={canHost && Number(mainStartup?.upcomingEvents ?? 0) === 0}");
    expect(page).toContain('const canHost = !!mainStartup?.isVerified;');
  });

  it('every prompt can be closed, stays closed for a while, and is kept per account', () => {
    expect(nudges).toContain('const HIDE_DAYS = { stale: 30, hiring: 90, events: 90 } as const;');
    expect(nudges).toContain('`founder_nudge:${founderId}:${n}`');
  });

  it('claims no audience numbers anywhere on the dashboard prompts', () => {
    expect(page).not.toMatch(/45K|\d+K\+|\d{2,},\d{3}\+/);
    expect(nudges).not.toMatch(/\d+K|\d+\+|\d+%|\dx\b/);
  });
});

describe('the email preview is for developers only', () => {
  it('does not exist on the live site', () => {
    const preview = src('app/dev/founder-emails/page.tsx');
    expect(preview).toContain("if (process.env.NODE_ENV === 'production') notFound();");
    expect(preview).toContain('sandbox=""');
  });

  it('sending stays behind its switch', () => {
    expect(src('lib/founder/engagement-run.ts')).toContain("export const engagementEmailsEnabled = () => process.env.FOUNDER_ENGAGEMENT_EMAILS === 'on';");
  });
});
