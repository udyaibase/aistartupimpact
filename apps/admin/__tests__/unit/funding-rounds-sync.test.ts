import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { planRoundSync, unchanged, cleanSource, type StoredRound, type IncomingRound } from '@/lib/funding-rounds-sync';
import { convertFromDbFormat, convertToSaveFormat, MAX_FUNDING_ROUNDS } from '@/components/shared/FundingRoundsManager';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const stored = (o: Partial<StoredRound> = {}): StoredRound => ({
  id: 'r1', roundType: 'Series A', amountUsd: '1250000000', amountInr: '104000000000', fxDerived: 'INR', announcedAt: '2024-05-01T00:00:00.000Z',
  leadInvestors: ['Accel'], allInvestors: ['Accel', 'Peak XV'], sourceUrl: 'https://news.example.com/a', ...o,
});
/** What the form sends back for a stored round when nobody touched it. */
const roundTrip = (rows: StoredRound[]) => convertToSaveFormat(convertFromDbFormat(rows)) as IncomingRound[];

describe('saving funding rounds from the admin form', () => {
  it('writes nothing when the form is saved untouched, so ids, links and sources survive', () => {
    const rows = [stored(), stored({ id: 'r2', roundType: 'Seed', amountUsd: '50000000', announcedAt: '2022-01-10T00:00:00.000Z', sourceUrl: null }),
      stored({ id: 'r3', fxDerived: 'USD', amountInr: '250000000000', amountUsd: '3000000000' })];
    const plan = planRoundSync(rows, roundTrip(rows));
    expect(plan).toMatchObject({ updates: [], inserts: [], deletes: [], untouched: 3 });
  });

  it('updates an edited round in place, inserts a new one and deletes only a removed one', () => {
    const rows = [stored(), stored({ id: 'r2', roundType: 'Seed' }), stored({ id: 'r3', roundType: 'Debt' })];
    const form = roundTrip(rows).filter((r) => r.id !== 'r3');
    form[0] = { ...form[0], amountUsd: 900_000_000 };
    form.push({ roundType: 'Grant', amountUsd: 100_000, amountInr: 9_400_000, fxDerived: 'INR', announcedAt: '2025-01-01', leadInvestors: [], allInvestors: [], sourceUrl: null });
    const plan = planRoundSync(rows, form);
    expect(plan.updates.map((r) => r.id)).toEqual(['r1']);
    expect(plan.inserts).toHaveLength(1);
    expect(plan.deletes).toEqual(['r3']);
  });

  it('treats a changed source link, date, type or investor as a change', () => {
    const base = roundTrip([stored()])[0];
    expect(unchanged(stored(), base)).toBe(true);
    expect(unchanged(stored(), { ...base, sourceUrl: 'https://other.example/x' })).toBe(false);
    expect(unchanged(stored(), { ...base, announcedAt: '2024-05-02' })).toBe(false);
    expect(unchanged(stored(), { ...base, roundType: 'Series B' })).toBe(false);
    expect(unchanged(stored(), { ...base, leadInvestors: ['Sequoia'] })).toBe(false);
  });

  it('never updates a round it was not given by this startup: an unknown id is a new round', () => {
    const plan = planRoundSync([stored()], [{ ...roundTrip([stored()])[0], id: 'someone-elses' }]);
    expect(plan.inserts).toHaveLength(1);
    expect(plan.deletes).toEqual(['r1']);
  });

  it('stores a source only when it is a web address', () => {
    expect(cleanSource(' https://a.example/x ')).toBe('https://a.example/x');
    expect(cleanSource('see press release')).toBeNull();
    expect(cleanSource('javascript:alert(1)')).toBeNull();
    expect(cleanSource('')).toBeNull();
  });

  it('writes only the typed amount on an update, and no longer deletes all rounds on save', () => {
    const lib = read('lib/funding-rounds-sync.ts');
    expect(lib).toContain(`"amountUsd" = \${r.amountUsd}, "fxDerived" = 'INR'`);
    expect(lib).toContain(`"amountInr" = \${r.amountInr}, "fxDerived" = 'USD'`);
    const actions = read('app/(dashboard)/startups-dir/startup-form-actions.ts');
    expect(actions).not.toContain('DELETE FROM "FundingRound" WHERE "startupId"');
    expect(actions).toContain('await syncFundingRounds(sql, id, data.fundingRounds);');
  });

  it('allows many rounds, and keeps a round type that is not in the list', () => {
    expect(MAX_FUNDING_ROUNDS).toBeGreaterThanOrEqual(50);
    expect(read('app/(dashboard)/startups-dir/[id]/edit/page.tsx')).not.toContain('maxRounds={10}');
    expect(read('components/shared/FundingRoundsManager.tsx')).toContain('!ROUND_TYPES.includes(round.roundType)');
  });
});

describe('admin startup edit page: social links', () => {
  it('loads the saved social links, so a save cannot wipe them', () => {
    expect(read('app/(dashboard)/startups-dir/actions.ts')).toContain('founders, "foundersData", "socialLinks", "createdAt"');
  });

  it('ignores drafts saved before the links were loaded', () => {
    const page = read('app/(dashboard)/startups-dir/[id]/edit/page.tsx');
    expect(page.match(/draft_admin_edit_startup_v2_/g)).toHaveLength(3);
    expect(page).not.toContain('`draft_admin_edit_startup_${startupId}`');
  });
});
