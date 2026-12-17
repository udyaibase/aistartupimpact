import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { calculateImpactScore, impactBand, IMPACT_MAX, type ImpactInputs } from '@/lib/impact-score';

const NOW = new Date('2026-06-15T00:00:00Z');
const base: ImpactInputs = { totalFundingUsdCents: 0, employeeCount: null, stage: null, foundedYear: null };
const score = (over: Partial<ImpactInputs>) => calculateImpactScore({ ...base, ...over }, NOW);
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('impact score, version 2', () => {
  it('adds up to 100 at most, across six parts', () => {
    expect(Object.values(IMPACT_MAX).reduce((a, b) => a + b, 0)).toBe(100);
    const top = score({
      totalFundingUsdCents: 5_000_000_000_00, employeeCount: 5000, stage: 'PUBLIC', foundedYear: 2000, isVerified: true,
      profile: { logo: true, description: true, website: true, founders: true }, openJobs: 12, recentUpdates: 4, followers: 9000,
    });
    expect(top.total).toBe(100);
    expect(top.band).toBe('Leading');
    for (const part of [top.funding, top.employees, top.stage, top.age, top.trust, top.activity]) expect(part.score).toBe(part.max);
  });

  it('scores nothing for an empty startup, and says what is missing instead of a silent zero', () => {
    const r = score({});
    expect(r.total).toBe(0);
    expect(r.band).toBe('Early');
    expect(r.employees.label).toBe('Team size not added');
    expect(r.age.label).toBe('Founding year not added');
    expect(r.funding.label).toBe('No funding on record');
    expect(r.trust.missing).toMatch(/Verify ownership/);
  });

  it('funding is worth 30 on a sliding scale, never negative, capped at the top', () => {
    expect(score({ totalFundingUsdCents: -100 }).funding.score).toBe(0);
    expect(score({ totalFundingUsdCents: 100_000_00 }).funding.score).toBe(6);
    expect(score({ totalFundingUsdCents: 1_000_000_00 }).funding.score).toBe(14);
    expect(score({ totalFundingUsdCents: 10_000_000_00 }).funding.score).toBe(22);
    expect(score({ totalFundingUsdCents: 100_000_000_00 }).funding.score).toBe(30);
    expect(score({ totalFundingUsdCents: 2_000_000_000_00 }).funding.score).toBe(30);
    expect(score({ totalFundingUsdCents: 5_000_000_00 }).funding.label).toBe('$5M raised');
    expect(score({ totalFundingUsdCents: 500_000_00 }).funding.label).toBe('$500K raised');
  });

  it('team is worth 20 on a sliding scale', () => {
    expect(score({ employeeCount: 0 }).employees.score).toBe(0);
    expect(score({ employeeCount: 10 }).employees.score).toBe(7);
    expect(score({ employeeCount: 500 }).employees.score).toBe(20);
    expect(score({ employeeCount: 1000 }).employees.score).toBe(20);
    expect(score({ employeeCount: 42 }).employees.label).toBe('42+ people');
    expect(score({ employeeCount: 600 }).employees.label).toBe('500+ people');
  });

  it('every stage has a score, later stages never score less, and bootstrapped counts the same as seed', () => {
    const schema = read('../../packages/database/prisma/schema.prisma');
    const stages = schema.slice(schema.indexOf('enum StartupStage {'), schema.indexOf('}', schema.indexOf('enum StartupStage {'))).split('\n').slice(1).map((l) => l.trim()).filter((l) => /^[A-Z_]+$/.test(l));
    expect(stages.length).toBeGreaterThan(10);
    for (const stage of stages) expect(score({ stage }).stage.score, stage).toBeGreaterThan(0);
    const of = (stage: string) => score({ stage }).stage.score;
    expect(of('BOOTSTRAPPED')).toBe(of('SEED'));
    expect(of('SEED')).toBeLessThanOrEqual(of('SERIES_A'));
    expect(of('SERIES_A')).toBeLessThanOrEqual(of('SERIES_C'));
    expect(of('PUBLIC')).toBe(10);
    expect(score({ stage: 'UNKNOWN' }).stage.score).toBe(0);
    expect(score({ stage: 'PRE_SERIES_A' }).stage.label).toBe('Pre-Series A');
  });

  it('years running is worth 10, full at 8 years, and a future founding year scores nothing', () => {
    expect(score({ foundedYear: 2026 }).age.score).toBe(0);
    expect(score({ foundedYear: 2022 }).age.score).toBe(5);
    expect(score({ foundedYear: 2018 }).age.score).toBe(10);
    expect(score({ foundedYear: 2001 }).age.score).toBe(10);
    expect(score({ foundedYear: 2031 }).age.score).toBe(0);
    expect(score({ foundedYear: 2023 }).age.label).toBe('3 years (founded 2023)');
  });

  it('trust: verified ownership is 10 and a complete profile is 5', () => {
    expect(score({ isVerified: true }).trust.score).toBe(10);
    expect(score({ profile: { logo: true, description: true, website: true, founders: true } }).trust.score).toBe(5);
    expect(score({ profile: { logo: true, description: true, website: false, founders: false } }).trust.score).toBe(3);
    const full = score({ isVerified: true, profile: { logo: true, description: true, website: true, founders: true } });
    expect(full.trust.score).toBe(15);
    expect(full.trust.missing).toBeUndefined();
    expect(score({ isVerified: true, profile: { logo: true, description: true, website: false, founders: true } }).trust.missing).toBe('add a website');
  });

  it('activity: hiring 5, a recent post or milestone 5, followers up to 5', () => {
    expect(score({ openJobs: 3 }).activity.score).toBe(5);
    expect(score({ recentUpdates: 1 }).activity.score).toBe(5);
    expect([0, 1, 10, 25, 100, 500].map((followers) => score({ followers }).activity.score)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(score({ openJobs: 1, recentUpdates: 2, followers: 600 }).activity.score).toBe(15);
    expect(score({ openJobs: 1, recentUpdates: 0, followers: 12 }).activity.label).toBe('Hiring now, no posts in 90 days, 12 followers');
  });

  it('a profitable bootstrapped company that is verified and active can out-score a funded but silent one', () => {
    const bootstrapped = score({ stage: 'BOOTSTRAPPED', employeeCount: 60, foundedYear: 2018, isVerified: true, profile: { logo: true, description: true, website: true, founders: true }, openJobs: 2, recentUpdates: 1, followers: 40 });
    const funded = score({ totalFundingUsdCents: 3_000_000_00, stage: 'SEED', employeeCount: 15, foundedYear: 2024 });
    expect(bootstrapped.total).toBeGreaterThan(funded.total);
  });

  it('reads the number as a band', () => {
    expect([0, 29, 30, 49, 50, 69, 70, 84, 85, 100].map(impactBand)).toEqual(['Early', 'Early', 'Emerging', 'Emerging', 'Growing', 'Growing', 'Established', 'Established', 'Leading', 'Leading']);
  });

  it('both apps use the one shared formula', () => {
    for (const app of ['.', '../admin']) {
      const lib = read(`${app}/lib/impact-score.ts`);
      expect(lib).toMatch(/export \* from '@udyaibase\/database\/impact-score-formula';/);
      expect(lib).not.toMatch(/function /);
    }
  });

  it('the stored score is refreshed after saves and approvals, and for every startup once a day', () => {
    expect(read('app/founder/startups/actions.ts').match(/refreshImpactScores\(\[/g)?.length).toBe(2);
    expect(read('lib/listings/fast-approval.ts')).toMatch(/await refreshImpactScores\(\[s\.id\]\);/);
    expect(read('../admin/lib/startup-review.ts')).toMatch(/await refreshImpactScores\(\[id\]\);/);
    expect(read('../admin/app/api/admin/listing-edits/route.ts')).toMatch(/await refreshImpactScores\(\[listing\.id\]\);/);
    expect(read('../admin/app/(dashboard)/startups-dir/startup-form-actions.ts').match(/await refreshImpactScores\(\[/g)?.length).toBe(2);
    expect(read('app/api/admin/impact-scores/route.ts')).toMatch(/await refreshImpactScores\(undefined, new Date\(\)\)/);
    expect(read('vercel.json')).toContain('/api/admin/impact-scores');
  });

  it('uses only public, countable signals, and a failed refresh never breaks a save', () => {
    const db = read('../../packages/database/impact-score.ts');
    expect(db).toMatch(/status: 'OPEN', deletedAt: null, moderationHold: false, isGeneral: false/);
    expect(db).toMatch(/status: 'PUBLISHED', deletedAt: null/);
    expect(db).toMatch(/status: 'ACTIVE', isPublic: true/);
    expect(db).toMatch(/confirmedAt: \{ not: null \}, unsubscribedAt: null \}, _count/);
    const refresh = db.slice(db.indexOf('export async function refreshImpactScores'));
    expect(refresh).toMatch(/\} catch \(err\) \{/);
    expect(refresh).not.toMatch(/throw /);
  });

  it('the page only compares with other startups when it is a compliment', () => {
    expect(read('app/(public)/startups/[slug]/page.tsx')).toMatch(/aheadOf = pct >= 50 \? pct : null;/);
  });
});
