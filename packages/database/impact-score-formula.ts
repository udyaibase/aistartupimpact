/**
 * Impact score, version 2. One formula for both apps (the website and the admin import it through their own
 * lib/impact-score.ts), so a startup can never have two different scores.
 *
 * 100 points:
 *   Funding        30   total raised, on a sliding (log) scale
 *   Team           20   team size, on a sliding (log) scale
 *   Stage          10   funding stage; bootstrapped counts the same as seed
 *   Years running  10   full marks at 8 years
 *   Trust          15   ownership verified (10) and a complete profile (5)
 *   Activity       15   hiring now (5), posted or added a milestone in the last 90 days (5), followers (up to 5)
 *
 * Version 1 was half funding and counted nothing a startup does here. Money still weighs most, but 30 points now
 * come from things a founder can act on. Everything used is already public on the startup's page.
 *
 * This file has no database code, so it is safe to import anywhere, including the browser.
 */

export interface ImpactPart { score: number; max: number; label: string; /** What to add to earn more here, when something is simply not filled in. */ missing?: string }

export interface ImpactScoreBreakdown {
  total: number;
  band: ImpactBand;
  funding: ImpactPart;
  employees: ImpactPart;
  stage: ImpactPart;
  age: ImpactPart;
  trust: ImpactPart;
  activity: ImpactPart;
}

export interface ImpactInputs {
  /** Sum of every funding round's amountUsd, in cents. */
  totalFundingUsdCents: number;
  employeeCount: number | null;
  stage: string | null;
  foundedYear: number | null;
  /** Ownership proven (the blue tick). */
  isVerified?: boolean;
  /** Which basics the profile has. */
  profile?: { logo: boolean; description: boolean; website: boolean; founders: boolean };
  /** Open public job listings from the startup's proven employer account. */
  openJobs?: number;
  /** Posts, stories and public milestones in the last 90 days. */
  recentUpdates?: number;
  followers?: number;
}

export const IMPACT_MAX = { funding: 30, employees: 20, stage: 10, age: 10, trust: 15, activity: 15 } as const;
/** How far back a post or milestone still counts as recent. */
export const IMPACT_RECENT_DAYS = 90;

export type ImpactBand = 'Early' | 'Emerging' | 'Growing' | 'Established' | 'Leading';
/** The word shown beside the number, so a visitor can read 57 without knowing the scale. */
export function impactBand(total: number): ImpactBand {
  if (total >= 85) return 'Leading';
  if (total >= 70) return 'Established';
  if (total >= 50) return 'Growing';
  if (total >= 30) return 'Emerging';
  return 'Early';
}

// Every StartupStage value needs an entry: a missing one scores 0 (tested).
const STAGE_SCORES: Record<string, number> = {
  IDEA: 1,
  PRE_SEED: 3,
  BOOTSTRAPPED: 5,
  SEED: 5,
  PRE_SERIES_A: 6,
  SERIES_A: 7,
  PRE_SERIES_B: 7,
  SERIES_B: 8,
  PRE_SERIES_C: 8,
  SERIES_C: 9,
  PRE_SERIES_D: 9,
  SERIES_D: 9,
  SERIES_E: 10,
  SERIES_F: 10,
  SERIES_G: 10,
  SERIES_I: 10,
  SERIES_J: 10,
  GROWTH: 10,
  PUBLIC: 10,
};

/** 0–30. $100K → 6, $1M → 14, $10M → 22, $100M and above → 30. */
function fundingScore(amountUsdCents: number): number {
  const usd = amountUsdCents / 100;
  if (!usd || usd <= 0) return 0;
  const log = Math.log10(usd);
  if (log < 5) return Math.max(0, Math.round((log / 5) * 6));
  return Math.min(30, Math.round(6 + ((log - 5) / 3) * 24));
}

/** 0–20. 10 people → 7, 50 → 13, 200 → 17, 500 and above → 20. */
function employeeScore(count: number | null): number {
  if (!count || count <= 0) return 0;
  if (count >= 500) return 20;
  return Math.min(20, Math.round(Math.max(0, (Math.log10(count) / Math.log10(500)) * 20)));
}

function stageScore(stage: string | null): number {
  return stage ? STAGE_SCORES[stage] ?? 0 : 0;
}

/** 0–10: 1.25 a year, full marks at 8 years. */
function ageScore(foundedYear: number | null, thisYear: number): number {
  if (!foundedYear) return 0;
  return Math.min(10, Math.round(Math.max(0, thisYear - foundedYear) * 1.25));
}

/** 0–5 by follower count. */
function followerScore(n: number): number {
  if (n >= 500) return 5;
  if (n >= 100) return 4;
  if (n >= 25) return 3;
  if (n >= 10) return 2;
  return n >= 1 ? 1 : 0;
}

function fundingLabel(amountUsdCents: number): string {
  const usd = amountUsdCents / 100;
  if (!usd || usd <= 0) return 'No funding on record';
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B raised`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(0)}M raised`;
  if (usd >= 1e3) return `$${(usd / 1e3).toFixed(0)}K raised`;
  return `$${usd.toFixed(0)} raised`;
}

function stageLabel(stage: string | null): string {
  const labels: Record<string, string> = {
    BOOTSTRAPPED: 'Bootstrapped', IDEA: 'Idea stage', PRE_SEED: 'Pre-Seed', SEED: 'Seed', PRE_SERIES_A: 'Pre-Series A',
    SERIES_A: 'Series A', PRE_SERIES_B: 'Pre-Series B', SERIES_B: 'Series B', PRE_SERIES_C: 'Pre-Series C', SERIES_C: 'Series C',
    PRE_SERIES_D: 'Pre-Series D', SERIES_D: 'Series D', SERIES_E: 'Series E', SERIES_F: 'Series F', SERIES_G: 'Series G',
    SERIES_I: 'Series I', SERIES_J: 'Series J', GROWTH: 'Growth stage', PUBLIC: 'Public company',
  };
  return stage ? labels[stage] || stage.replace(/_/g, ' ') : 'Stage not set';
}

const people = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/**
 * The score and how it is made up. The four original inputs are required; the rest default to "nothing yet", so a
 * caller that only knows the basics still gets a valid (lower) score until the daily refresh fills in the rest.
 */
export function calculateImpactScore(params: ImpactInputs, now: Date = new Date()): ImpactScoreBreakdown {
  const thisYear = now.getFullYear();
  const f = fundingScore(params.totalFundingUsdCents);
  const e = employeeScore(params.employeeCount);
  const s = stageScore(params.stage);
  const a = ageScore(params.foundedYear, thisYear);

  const profile = params.profile ?? { logo: false, description: false, website: false, founders: false };
  const filled = [profile.logo, profile.description, profile.website, profile.founders].filter(Boolean).length;
  const gaps = [!profile.logo && 'a logo', !profile.description && 'a fuller description', !profile.website && 'a website', !profile.founders && 'the founders'].filter(Boolean) as string[];
  const t = (params.isVerified ? 10 : 0) + Math.round((filled / 4) * 5);

  const hiring = (params.openJobs ?? 0) > 0;
  const posted = (params.recentUpdates ?? 0) > 0;
  const followers = Math.max(0, params.followers ?? 0);
  const act = (hiring ? 5 : 0) + (posted ? 5 : 0) + followerScore(followers);

  const total = f + e + s + a + t + act;
  const years = params.foundedYear ? Math.max(0, thisYear - params.foundedYear) : 0;

  return {
    total,
    band: impactBand(total),
    funding: { score: f, max: IMPACT_MAX.funding, label: fundingLabel(params.totalFundingUsdCents) },
    employees: {
      score: e, max: IMPACT_MAX.employees,
      label: params.employeeCount && params.employeeCount > 0 ? (params.employeeCount >= 500 ? '500+ people' : `${params.employeeCount}+ people`) : 'Team size not added',
      ...(params.employeeCount && params.employeeCount > 0 ? {} : { missing: 'Add the team size' }),
    },
    stage: { score: s, max: IMPACT_MAX.stage, label: stageLabel(params.stage) },
    age: {
      score: a, max: IMPACT_MAX.age,
      label: params.foundedYear ? (years <= 0 ? `Founded ${params.foundedYear}` : `${years} year${years === 1 ? '' : 's'} (founded ${params.foundedYear})`) : 'Founding year not added',
      ...(params.foundedYear ? {} : { missing: 'Add the founding year' }),
    },
    trust: {
      score: t, max: IMPACT_MAX.trust,
      label: `${params.isVerified ? 'Ownership verified' : 'Ownership not verified'}, ${filled === 4 ? 'profile complete' : `profile ${filled} of 4 basics`}`,
      ...(params.isVerified && !gaps.length ? {} : { missing: [!params.isVerified && 'Verify ownership', gaps.length && `add ${gaps.join(', ')}`].filter(Boolean).join('; ') }),
    },
    activity: {
      score: act, max: IMPACT_MAX.activity,
      label: [hiring ? 'Hiring now' : 'Not hiring', posted ? 'posted recently' : `no posts in ${IMPACT_RECENT_DAYS} days`, followers ? people(followers, 'follower', 'followers') : 'no followers yet'].join(', '),
    },
  };
}
