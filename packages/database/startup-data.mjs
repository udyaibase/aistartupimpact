// Phase 1 of the startup data review: export every startup and funding round, and check the numbers
// against each other. READ ONLY: this script never writes to the database.
//
//   node startup-data.mjs check      (default) export + checks, saved under ~/udyaibase-startup-data/
//   node startup-data.mjs selftest   checks the checks, without a database
//
// What it can find with no outside source: totals that do not match the rounds, rupee and dollar amounts that
// disagree, the same round entered twice, dates that cannot be right, amounts unusual for the round type,
// rounds nobody can verify (no source link), and startups listed twice. It cannot say whether a number is
// TRUE: that needs the source article (phases 3 and 4). Run it through scripts/startup-data.sh.
import { writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const OUT = join(homedir(), 'udyaibase-startup-data');
const DAY = 86_400_000;

/** Usual upper size of a round, in US dollars. Above it the amount is worth a second look (it may be a typo). */
const USUAL_MAX_USD = [
  [/^pre ?seed|^angel|^angle/i, 5e6], [/^seed/i, 30e6], [/^pre ?series a/i, 40e6], [/^series a/i, 150e6],
  [/^pre ?series b/i, 150e6], [/^series b/i, 400e6], [/^series c/i, 800e6], [/^grant|^debt|^bridge/i, 200e6],
];
/** Round types are stored in more than one spelling ("Series A", "SERIES_A", "Pre-Seed"): compare them as one. */
export const typeKey = (type) => (type || '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
/** How far along a round type is, to compare with the stage shown on the startup. */
const RANK = [[/^pre ?seed|^angel|^angle/i, 1], [/^seed/i, 2], [/^pre ?series a/i, 3], [/^series a/i, 4], [/^pre ?series b/i, 5], [/^series b/i, 6],
  [/^pre ?series c/i, 7], [/^series c/i, 8], [/^pre ?series d/i, 9], [/^series d/i, 10], [/^series e/i, 11], [/^series f/i, 12], [/^series [g-z]/i, 13]];
const STAGE_RANK = { BOOTSTRAPPED: 0, IDEA: 0, PRE_SEED: 1, SEED: 2, PRE_SERIES_A: 3, SERIES_A: 4, PRE_SERIES_B: 5, SERIES_B: 6, PRE_SERIES_C: 7, SERIES_C: 8, PRE_SERIES_D: 9, SERIES_D: 10, SERIES_E: 11, SERIES_F: 12 };
const rankOf = (type) => RANK.find(([re]) => re.test(typeKey(type)))?.[1] ?? null;

const num = (v) => (v == null ? null : Number(v));
/** The round in US dollars: its own dollar amount, else its rupee amount at the rate of that day. */
const usdOf = (r, rate) => (num(r.amountUsd) ? num(r.amountUsd) / 100 : num(r.amountInr) ? num(r.amountInr) / 100 / rate : null);
export const hostOf = (url) => {
  try { return new URL(/^https?:/i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};
const nameKey = (s) => (s || '').toLowerCase().replace(/\b(ai|labs?|technologies|technology|tech|pvt|private|ltd|limited|inc|india)\b/g, '').replace(/[^a-z0-9]/g, '');
const money = (usd) => (usd >= 1e9 ? `$${(usd / 1e9).toFixed(2)}B` : usd >= 1e6 ? `$${(usd / 1e6).toFixed(1)}M` : `$${Math.round(usd / 1e3)}K`);
const day = (d) => new Date(d).toISOString().slice(0, 10);

/**
 * Every finding, as { level, kind, startup, slug, round, detail }.
 * level: WRONG = the data contradicts itself; CHECK = unusual, look at it; UNVERIFIED = nothing to check it against.
 * Pure: everything is passed in, so it can be tested without a database.
 */
export function checkAll({ startups, rounds, rateOn, today = new Date() }) {
  const out = [];
  const byStartup = new Map();
  for (const r of rounds) byStartup.set(r.startupId, [...(byStartup.get(r.startupId) ?? []), r]);
  const sById = new Map(startups.map((s) => [s.id, s]));
  const add = (level, kind, s, r, detail) => out.push({ level, kind, startup: s?.name ?? '(startup not found)', slug: s?.slug ?? '', round: r ? `${r.roundType} ${day(r.announcedAt)}` : '', roundSlug: r?.slug ?? '', detail });

  for (const r of rounds) {
    const s = sById.get(r.startupId);
    const when = new Date(r.announcedAt);
    const rate = rateOn(when);
    const inr = num(r.amountInr), usdCents = num(r.amountUsd);
    const usd = usdOf(r, rate);

    // Nothing to check it against
    if (!r.sourceUrl || !r.sourceUrl.trim()) add('UNVERIFIED', 'no source link', s, r, 'No source link, so the round cannot be checked');
    else {
      const h = hostOf(r.sourceUrl);
      if (!h || !h.includes('.')) add('WRONG', 'source link is not a web address', s, r, r.sourceUrl.slice(0, 80));
      else if (s?.websiteUrl && h === hostOf(s.websiteUrl)) add('CHECK', 'source is the startup\'s own site', s, r, `${h}: a company's own page is a weaker source than a news report`);
    }
    if (!inr && !usdCents) add('UNVERIFIED', 'no amount', s, r, 'Amount not recorded (may be undisclosed)');

    // Rupees and dollars typed by hand must agree
    if (inr && usdCents && !r.fxDerived) {
      const implied = inr / usdCents;
      if (Math.abs(implied / rate - 1) > 0.12) add('WRONG', 'rupee and dollar amounts disagree', s, r, `₹${(inr / 1e9).toFixed(2)} cr vs ${money(usdCents / 100)}: that is ₹${implied.toFixed(1)} per dollar, but the rate that day was about ₹${rate.toFixed(1)}`);
    }

    // Dates
    if (when.getTime() > today.getTime() + DAY) add('WRONG', 'date in the future', s, r, day(when));
    if (when.getUTCFullYear() < 2000) add('WRONG', 'date too old', s, r, day(when));
    if (s?.foundedYear && when.getUTCFullYear() < s.foundedYear) add('WRONG', 'round before the founding year', s, r, `Round in ${when.getUTCFullYear()}, founded ${s.foundedYear}`);

    // Size
    if (usd != null) {
      const usual = USUAL_MAX_USD.find(([re]) => re.test(typeKey(r.roundType)))?.[1];
      if (usual && usd > usual) add('CHECK', 'amount unusually large for the round type', s, r, `${money(usd)} for a ${r.roundType} (usually under ${money(usual)})`);
      if (usd > 2e9) add('CHECK', 'amount over $2B', s, r, money(usd));
      if (usd > 0 && usd < 10_000) add('CHECK', 'amount under $10K', s, r, `$${Math.round(usd)}: possibly typed in the wrong unit`);
      const val = num(r.valuation);
      if (val && inr && val < inr) add('WRONG', 'valuation smaller than the round', s, r, 'The company cannot be worth less than what was just invested');
    }

    // Investors
    const all = (r.allInvestors ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean);
    const lead = (r.leadInvestors ?? []).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (all.length === 0 && lead.length === 0) add('UNVERIFIED', 'no investors named', s, r, '');
    if (!s) add('WRONG', 'round without a startup', null, r, r.startupId);
    else if (s.deletedAt) add('CHECK', 'round on a hidden startup', s, r, 'The startup is hidden; its round may still count in totals');
  }

  // Within one startup
  for (const [startupId, list] of byStartup) {
    const s = sById.get(startupId);
    const sorted = [...list].sort((a, b) => new Date(a.announcedAt) - new Date(b.announcedAt));
    for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      const gap = (new Date(b.announcedAt) - new Date(a.announcedAt)) / DAY;
      const ua = usdOf(a, rateOn(new Date(a.announcedAt))), ub = usdOf(b, rateOn(new Date(b.announcedAt)));
      const sameAmount = ua && ub && Math.abs(ua / ub - 1) < 0.03;
      const sameType = typeKey(a.roundType) === typeKey(b.roundType);
      if ((sameAmount && gap <= 90) || (sameType && sameAmount && gap <= 365) || (sameType && gap <= 30))
        add('CHECK', 'looks like the same round twice', s, b, `Also: ${a.roundType} ${day(a.announcedAt)}${ua ? ` ${money(ua)}` : ''}  /  this one${ub ? ` ${money(ub)}` : ''}`);
      const ra = rankOf(a.roundType), rb = rankOf(b.roundType);
      if (ra && rb && ra > rb + 1 && gap > 30) add('CHECK', 'rounds out of order', s, b, `${b.roundType} (${day(b.announcedAt)}) comes after ${a.roundType} (${day(a.announcedAt)})`);
    }
  }

  // Startups
  const domains = new Map(), names = new Map();
  for (const s of startups) {
    if (s.deletedAt) continue;
    const list = byStartup.get(s.id) ?? [];
    const sum = list.reduce((n, r) => n + (num(r.amountInr) ?? 0), 0);
    const total = num(s.totalFundingInr) ?? 0;
    if (total > 0 && list.length === 0) add('UNVERIFIED', 'total funding with no rounds', s, null, `Shows ₹${(total / 1e9).toFixed(2)} cr raised, but no round is recorded`);
    else if (list.length > 0 && Math.abs(total - sum) > Math.max(sum, total) * 0.01) add('WRONG', 'total does not match the rounds', s, null, `Total shown ₹${(total / 1e9).toFixed(2)} cr, the rounds add up to ₹${(sum / 1e9).toFixed(2)} cr`);
    const top = Math.max(0, ...list.map((r) => rankOf(r.roundType) ?? 0));
    const stage = STAGE_RANK[s.stage];
    if (top && stage != null && top >= stage + 2) add('CHECK', 'stage behind the latest round', s, null, `Stage shown: ${s.stage}, but a ${list.find((r) => rankOf(r.roundType) === top).roundType} is recorded`);
    if (s.foundedYear && (s.foundedYear > today.getUTCFullYear() || s.foundedYear < 1980)) add('WRONG', 'founding year cannot be right', s, null, String(s.foundedYear));
    if (!s.websiteUrl) add('UNVERIFIED', 'no website', s, null, '');
    const h = s.websiteUrl && hostOf(s.websiteUrl);
    if (h) domains.set(h, [...(domains.get(h) ?? []), s]);
    const k = nameKey(s.name);
    if (k.length >= 3) names.set(k, [...(names.get(k) ?? []), s]);
  }
  const SHARED = /^(linkedin\.com|github\.com|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|linktr\.ee|notion\.site|sites\.google\.com|play\.google\.com|apps\.apple\.com)$/;
  for (const [h, list] of domains) if (list.length > 1 && !SHARED.test(h)) for (const s of list) add('CHECK', 'same website as another startup', s, null, `${h}: also ${list.filter((x) => x !== s).map((x) => x.name).join(', ')}`);
  for (const [, list] of names) if (list.length > 1) for (const s of list) add('CHECK', 'same name as another startup', s, null, `Also: ${list.filter((x) => x !== s).map((x) => `${x.name} (/startups/${x.slug})`).join(', ')}`);
  return out;
}

const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');

async function main() {
  const mode = process.argv[2] || 'check';
  if (mode === 'selftest') return selftest();
  if (mode === 'profiles') return profiles();
  if (mode !== 'check') { console.error('Use: check, profiles or selftest.'); process.exit(1); }
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const startups = await prisma.$queryRaw`SELECT id, name, slug, "websiteUrl", "foundedYear", stage::text AS stage, "totalFundingInr", "isApproved", "isVerified", "ownerId", "claimStatus"::text AS "claimStatus", "deletedAt", "headquartersCity", category FROM "Startup"`;
    const rounds = await prisma.$queryRaw`SELECT id, slug, "startupId", "roundType", "amountInr", "amountUsd", "fxDerived", "fxUsdInr", "announcedAt", "leadInvestors", "allInvestors", valuation, "sourceUrl" FROM "FundingRound"`;
    const rates = await prisma.$queryRaw`SELECT day, "usdInr" FROM "ExchangeRate" ORDER BY day ASC`;
    const table = rates.map((r) => [new Date(r.day).getTime(), r.usdInr]);
    // The rate on a day: the nearest earlier day on record, else the first on record, else a plain fallback.
    const rateOn = (d) => { let v = table[0]?.[1] ?? 84; for (const [t, x] of table) { if (t > d.getTime()) break; v = x; } return v; };

    const found = checkAll({ startups, rounds, rateOn });
    mkdirSync(OUT, { recursive: true });
    const plain = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
    writeFileSync(join(OUT, 'startups.json'), JSON.stringify(plain(startups)));
    writeFileSync(join(OUT, 'rounds.json'), JSON.stringify(plain(rounds)));
    const order = { WRONG: 0, CHECK: 1, UNVERIFIED: 2 };
    found.sort((a, b) => order[a.level] - order[b.level] || a.kind.localeCompare(b.kind) || a.startup.localeCompare(b.startup));
    writeFileSync(join(OUT, 'number-checks.csv'), csv(found, ['level', 'kind', 'startup', 'slug', 'round', 'roundSlug', 'detail']));

    const live = startups.filter((s) => !s.deletedAt);
    console.log(`${live.length} startups (${live.filter((s) => s.isApproved).length} approved, ${startups.length - live.length} hidden), ${rounds.length} funding rounds, ${table.length} days of exchange rates.\n`);
    const types = new Map(); for (const r of rounds) types.set(r.roundType, (types.get(r.roundType) ?? 0) + 1);
    console.log('Round types in use: ' + [...types].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n})`).join(', ') + '\n');
    for (const level of ['WRONG', 'CHECK', 'UNVERIFIED']) {
      const rows = found.filter((f) => f.level === level);
      console.log(`${level}  ${rows.length}   ${level === 'WRONG' ? 'the data contradicts itself' : level === 'CHECK' ? 'unusual: look at it' : 'nothing to check it against'}`);
      const kinds = new Map(); for (const f of rows) kinds.set(f.kind, [...(kinds.get(f.kind) ?? []), f]);
      for (const [kind, list] of [...kinds].sort((a, b) => b[1].length - a[1].length)) {
        console.log(`  ${String(list.length).padStart(5)}  ${kind}`);
        for (const f of list.slice(0, 3)) console.log(`           ${f.startup}${f.round ? ` · ${f.round}` : ''}${f.detail ? `: ${f.detail}` : ''}`.slice(0, 190));
      }
      console.log();
    }
    const withSource = rounds.filter((r) => r.sourceUrl && r.sourceUrl.trim()).length;
    console.log(`Rounds with a source link: ${withSource} of ${rounds.length} (${rounds.length ? Math.round((withSource / rounds.length) * 100) : 0}%).`);
    console.log(`\nSaved in ${OUT}:  number-checks.csv (every finding), startups.json, rounds.json`);
    console.log('This is a report. Nothing in the database was changed.');
  } finally {
    await prisma.$disconnect();
  }
}

/**
 * What a reader needs to file a startup under a sector: its own words about itself. READ ONLY.
 * Saved outside the project, like every other export of this review.
 */
async function profiles() {
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const [, rows] = await prisma.$transaction([
      prisma.$executeRawUnsafe('SET TRANSACTION READ ONLY'),
      prisma.$queryRaw`SELECT slug, name, tagline, LEFT(description, 700) AS description, "aiUseCase", category, "businessType", "websiteUrl",
          "headquartersCity" AS city, stage::text AS stage,
          ("ownerId" IS NOT NULL OR "isVerified" OR "claimStatus"::text IN ('CLAIMED', 'VERIFIED')) AS owned
        FROM "Startup" WHERE "deletedAt" IS NULL AND "isApproved" = true ORDER BY name`,
    ]);
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, 'profiles.json'), JSON.stringify(rows));
    const bare = rows.filter((r) => !(r.description || '').trim() && !(r.tagline || '').trim()).length;
    console.log(`${rows.length} listed startups saved to ${join(OUT, 'profiles.json')}.`);
    console.log(`${bare} have neither a tagline nor a description, so they can only be filed from their name and website.`);
    console.log('Nothing in the database was changed.');
  } finally {
    await prisma.$disconnect();
  }
}

function selftest() {
  const today = new Date('2026-12-18T00:00:00Z');
  const rateOn = () => 84;
  const S = (o) => ({ id: 's1', name: 'Acme AI', slug: 'acme-ai', websiteUrl: 'https://acme.ai', foundedYear: 2020, stage: 'SERIES_A', totalFundingInr: 0n, deletedAt: null, ...o });
  const R = (o) => ({ id: Math.random().toString(36), slug: 'r', startupId: 's1', roundType: 'Series A', amountInr: 84_00_00_000_00n, amountUsd: 10_000_000_00n, fxDerived: 'INR', announcedAt: '2024-05-01', leadInvestors: ['X'], allInvestors: ['X'], valuation: null, sourceUrl: 'https://news.example.com/a', ...o });
  const kinds = (startups, rounds) => checkAll({ startups, rounds, rateOn, today }).map((f) => f.kind);
  const t = []; const ok = (name, cond) => t.push([name, !!cond]);
  const clean = S({ totalFundingInr: 84_00_00_000_00n });
  ok('a clean record has no findings', kinds([clean], [R({})]).length === 0);
  ok('no source link', kinds([clean], [R({ sourceUrl: '' })]).includes('no source link'));
  ok('source that is not a web address', kinds([clean], [R({ sourceUrl: 'see press release' })]).includes('source link is not a web address'));
  ok('source on the startup\'s own site', kinds([clean], [R({ sourceUrl: 'https://www.acme.ai/blog/raise' })]).includes('source is the startup\'s own site'));
  ok('rupees and dollars disagree', kinds([S({ totalFundingInr: 84_00_00_000_00n })], [R({ fxDerived: null, amountUsd: 1_000_000_00n })]).includes('rupee and dollar amounts disagree'));
  ok('a calculated amount is not compared with itself', !kinds([clean], [R({ fxDerived: 'USD', amountUsd: 1_000_000_00n })]).includes('rupee and dollar amounts disagree'));
  ok('hand-typed amounts that agree pass', !kinds([clean], [R({ fxDerived: null })]).includes('rupee and dollar amounts disagree'));
  ok('future date', kinds([clean], [R({ announcedAt: '2027-03-01' })]).includes('date in the future'));
  ok('round before founding', kinds([clean], [R({ announcedAt: '2018-03-01' })]).includes('round before the founding year'));
  ok('seed of $200M is unusual', kinds([S({ totalFundingInr: 1680_00_00_000_00n })], [R({ roundType: 'Seed', amountInr: 1680_00_00_000_00n, amountUsd: 200_000_000_00n })]).includes('amount unusually large for the round type'));
  ok('the stored spelling SEED / PRE_SEED / Pre-Seed is understood', kinds([S({ totalFundingInr: 1680_00_00_000_00n })], [R({ roundType: 'PRE_SEED', amountInr: 1680_00_00_000_00n, amountUsd: 200_000_000_00n })]).includes('amount unusually large for the round type') && typeKey('Pre-Series A') === typeKey('PRE_SERIES_A'));
  ok('stage check works with stored spelling', kinds([S({ stage: 'SEED', totalFundingInr: 84_00_00_000_00n })], [R({ roundType: 'SERIES_B' })]).includes('stage behind the latest round'));
  ok('tiny amount', kinds([S({ totalFundingInr: 84_000_00n })], [R({ amountInr: 84_000_00n, amountUsd: 1_000_00n })]).includes('amount under $10K'));
  ok('valuation below the round', kinds([clean], [R({ valuation: 1_00_00_000_00n })]).includes('valuation smaller than the round'));
  ok('same round twice', kinds([S({ totalFundingInr: 168_00_00_000_00n })], [R({}), R({ announcedAt: '2024-05-20' })]).includes('looks like the same round twice'));
  ok('two different rounds two years apart are fine', !kinds([S({ totalFundingInr: 504_00_00_000_00n, stage: 'SERIES_B' })], [R({}), R({ roundType: 'Series B', announcedAt: '2026-05-20', amountInr: 420_00_00_000_00n, amountUsd: 50_000_000_00n })]).includes('looks like the same round twice'));
  ok('seed after series B is out of order', kinds([S({ totalFundingInr: 168_00_00_000_00n, stage: 'SERIES_B' })], [R({ roundType: 'Series B', announcedAt: '2023-01-01' }), R({ roundType: 'Seed', announcedAt: '2025-01-01', amountUsd: 9_000_000_00n, amountInr: 75_60_00_000_00n })]).includes('rounds out of order'));
  ok('total does not match', kinds([S({ totalFundingInr: 10_00_00_000_00n })], [R({})]).includes('total does not match the rounds'));
  ok('total with no rounds', kinds([S({ totalFundingInr: 10_00_00_000_00n })], []).includes('total funding with no rounds'));
  ok('stage behind the latest round', kinds([S({ stage: 'SEED', totalFundingInr: 84_00_00_000_00n })], [R({})]).includes('stage behind the latest round'));
  ok('same website twice', kinds([clean, S({ id: 's2', name: 'Other Co', slug: 'other', totalFundingInr: 0n })], [R({})]).includes('same website as another startup'));
  ok('same name twice', kinds([clean, S({ id: 's2', name: 'ACME Labs', slug: 'acme-labs', websiteUrl: 'https://acmelabs.in', totalFundingInr: 0n })], [R({})]).includes('same name as another startup'));
  ok('a hidden startup is not compared', !kinds([clean, S({ id: 's2', slug: 'x', deletedAt: '2026-01-01', totalFundingInr: 0n })], [R({})]).includes('same website as another startup'));
  ok('linkedin as a website is not a duplicate', !kinds([S({ websiteUrl: 'https://linkedin.com/company/a', totalFundingInr: 84_00_00_000_00n }), S({ id: 's2', name: 'Zed', slug: 'zed', websiteUrl: 'https://linkedin.com/company/z' })], [R({})]).includes('same website as another startup'));
  ok('host is read with or without https and www', hostOf('www.Acme.ai/x') === 'acme.ai' && hostOf('https://acme.ai') === 'acme.ai');
  const failed = t.filter(([, pass]) => !pass);
  for (const [name, pass] of t) console.log(`${pass ? 'ok  ' : 'FAIL'}  ${name}`);
  console.log(failed.length ? `\n${failed.length} of ${t.length} FAILED` : `\nAll ${t.length} checks passed.`);
  process.exit(failed.length ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
