// Startup data review: apply the corrections. Run through scripts/startup-fixes.sh.
//
//   node startup-fixes.mjs preview   (default) shows what would change. Changes nothing.
//   node startup-fixes.mjs apply     does it, in one step: all of it or none of it.
//   node startup-fixes.mjs undo      puts back everything the last apply changed.
//
// Two kinds of fixes.
//  From the list (startup-fixes.json), each one researched and carrying its source:
//    - a funding round's amount, type or date is corrected, and its source link is stored
//    - a round that is a second copy of another is removed (the whole row is saved, so undo restores it)
//    - a founding year is corrected
//    - a startup listed twice becomes one: the copy is hidden, its link redirects, rounds the kept one lacks move over
//  Worked out from the data itself, with no judgment involved:
//    - names with stray spaces are trimmed
//    - a stage that is behind the startup's own latest round is brought up to it
//    - every startup's total funding is set to the sum of its rounds (the site's own rule)
//
// A startup that a founder owns, has claimed or has verified is never changed by a rule (only its total, which is
// arithmetic): it is listed for a decision by hand. A correction is applied only if the record still holds the
// value the list expects, so anything edited since is left alone.
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { typeKey } from './startup-data.mjs';

const plan = JSON.parse(readFileSync(process.env.PLAN_FILE || new URL('./startup-fixes.json', import.meta.url), 'utf8'));
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }
const OUT = join(homedir(), 'udyaibase-startup-data');
const UNDO_FILE = join(OUT, `fixes-undo${process.env.TARGET === 'dev' ? '-dev' : ''}.json`);
const say = (s = '') => console.log(s);
const prisma = new PrismaClient();

const RANK = [[/^pre ?seed|^angel|^angle/, 1], [/^seed/, 2], [/^pre ?series a/, 3], [/^series a/, 4], [/^pre ?series b/, 5], [/^series b/, 6],
  [/^pre ?series c/, 7], [/^series c/, 8], [/^pre ?series d/, 9], [/^series d/, 10], [/^series e/, 11], [/^series f/, 12]];
const STAGES = ['', 'PRE_SEED', 'SEED', 'PRE_SERIES_A', 'SERIES_A', 'PRE_SERIES_B', 'SERIES_B', 'PRE_SERIES_C', 'SERIES_C', 'PRE_SERIES_D', 'SERIES_D', 'SERIES_E', 'SERIES_F'];
const STAGE_RANK = { BOOTSTRAPPED: 0, IDEA: 0, ...Object.fromEntries(STAGES.map((s, i) => [s, i]).filter(([s]) => s)) };
const rankOf = (type) => RANK.find(([re]) => re.test(typeKey(type)))?.[1] ?? null;
const day = (d) => new Date(d).toISOString().slice(0, 10);
const usd = (cents) => { const v = Number(cents ?? 0) / 100; return v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${Math.round(v)}`; };
const owned = (s) => !!s.ownerId || s.isVerified || ['CLAIMED', 'VERIFIED'].includes(s.claimStatus);
/** Still what the list expects? `was` holds whole dollars, a type and a date. */
const stillAs = (r, was) => !was || ((was.usd == null || Number(r.amountUsd ?? 0) === Math.round(was.usd * 100)) && (!was.type || typeKey(r.roundType) === typeKey(was.type)) && (!was.date || day(r.announcedAt) === was.date));
const ROUND_COLS = ['id', 'slug', 'startupId', 'roundType', 'amountInr', 'amountUsd', 'fxDerived', 'fxUsdInr', 'announcedAt', 'leadInvestors', 'allInvestors', 'valuation', 'sourceUrl', 'createdAt'];
const plain = (o) => JSON.parse(JSON.stringify(o, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));

async function recalcTotals(db) {
  return db.$queryRaw`UPDATE "Startup" s SET "totalFundingInr" = t.sum FROM (
      SELECT st.id, COALESCE((SELECT SUM(fr."amountInr") FROM "FundingRound" fr WHERE fr."startupId" = st.id), 0)::bigint AS sum FROM "Startup" st
    ) t WHERE t.id = s.id AND s."totalFundingInr" IS DISTINCT FROM t.sum RETURNING s.id`;
}

try {
  if (mode === 'undo') {
    let u;
    try { u = JSON.parse(readFileSync(UNDO_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; console.error(`STOP: no saved state found at ${UNDO_FILE}. Nothing changed.`); process.exit(1); }
    const n = { rounds: 0, restored: 0, moved: 0, startups: 0, totals: 0, left: 0 };
    await prisma.$transaction(async (tx) => {
      for (const r of u.roundsDeleted) {
        const have = await tx.$queryRaw`SELECT 1 FROM "FundingRound" WHERE id = ${r.id}`;
        if (have.length) continue;
        await tx.$executeRaw`INSERT INTO "FundingRound" (id, slug, "startupId", "roundType", "amountInr", "amountUsd", "fxDerived", "fxUsdInr", "announcedAt", "leadInvestors", "allInvestors", valuation, "sourceUrl", "createdAt")
          VALUES (${r.id}, ${r.slug}, ${r.startupId}, ${r.roundType}, ${r.amountInr == null ? null : BigInt(r.amountInr)}, ${r.amountUsd == null ? null : BigInt(r.amountUsd)}, ${r.fxDerived}, ${r.fxUsdInr}, ${new Date(r.announcedAt)}, ${r.leadInvestors}::text[], ${r.allInvestors}::text[], ${r.valuation == null ? null : BigInt(r.valuation)}, ${r.sourceUrl}, ${new Date(r.createdAt)})`;
        n.restored++;
      }
      for (const m of u.roundsMoved) n.moved += await tx.$executeRaw`UPDATE "FundingRound" SET "startupId" = ${m.from} WHERE id = ${m.id} AND "startupId" = ${m.to}`;
      for (const c of u.roundsChanged) {
        const [r] = await tx.$queryRaw`SELECT "roundType", "amountUsd", "announcedAt", "sourceUrl" FROM "FundingRound" WHERE id = ${c.id}`;
        // Put back only what is still as this script left it.
        if (!r || typeKey(r.roundType) !== typeKey(c.to.roundType) || Number(r.amountUsd ?? 0) !== Number(c.to.amountUsd ?? 0) || day(r.announcedAt) !== day(c.to.announcedAt)) { n.left++; continue; }
        await tx.$executeRaw`UPDATE "FundingRound" SET "roundType" = ${c.from.roundType}, "amountUsd" = ${c.from.amountUsd == null ? null : BigInt(c.from.amountUsd)}, "announcedAt" = ${new Date(c.from.announcedAt)}, "sourceUrl" = ${c.from.sourceUrl} WHERE id = ${c.id}`;
        n.rounds++;
      }
      for (const c of u.startupsChanged) {
        const [s] = await tx.$queryRaw`SELECT name, "websiteUrl", "foundedYear", stage::text AS stage, "deletedAt", "previousSlugs" FROM "Startup" WHERE id = ${c.id}`;
        if (!s) continue;
        if (c.field === 'name' && s.name === c.to) await tx.$executeRaw`UPDATE "Startup" SET name = ${c.from} WHERE id = ${c.id}`;
        else if (c.field === 'websiteUrl' && s.websiteUrl === c.to) await tx.$executeRaw`UPDATE "Startup" SET "websiteUrl" = ${c.from} WHERE id = ${c.id}`;
        else if (c.field === 'foundedYear' && s.foundedYear === c.to) await tx.$executeRaw`UPDATE "Startup" SET "foundedYear" = ${c.from} WHERE id = ${c.id}`;
        else if (c.field === 'stage' && s.stage === c.to) await tx.$executeRaw`UPDATE "Startup" SET stage = ${c.from}::"StartupStage" WHERE id = ${c.id}`;
        else if (c.field === 'hidden' && s.deletedAt) await tx.$executeRaw`UPDATE "Startup" SET "deletedAt" = NULL, "reviewNote" = ${c.note} WHERE id = ${c.id}`;
        else if (c.field === 'previousSlugs') await tx.$executeRaw`UPDATE "Startup" SET "previousSlugs" = ${c.from}::text[] WHERE id = ${c.id}`;
        else { n.left++; continue; }
        n.startups++;
      }
      for (const t of u.totals) n.totals += await tx.$executeRaw`UPDATE "Startup" SET "totalFundingInr" = ${BigInt(t.from)} WHERE id = ${t.id}`;
    }, { timeout: 300_000, maxWait: 30_000 });
    say(`Undone: ${n.rounds} rounds put back as they were, ${n.restored} removed rounds restored, ${n.moved} rounds moved back, ${n.startups} startup changes reversed, ${n.totals} totals put back${n.left ? `, ${n.left} left alone (changed again since)` : ''}.`);
    process.exit(0);
  }

  const startups = await prisma.$queryRaw`SELECT id, name, slug, "websiteUrl", "previousSlugs", "foundedYear", stage::text AS stage, "totalFundingInr", "ownerId", "isVerified", "claimStatus"::text AS "claimStatus", "deletedAt", "reviewNote" FROM "Startup"`;
  const rounds = await prisma.$queryRaw`SELECT * FROM "FundingRound"`;
  const sBySlug = new Map(startups.map((s) => [s.slug, s]));
  const sById = new Map(startups.map((s) => [s.id, s]));
  const rById = new Map(rounds.map((r) => [r.id, r]));
  const did = mode === 'apply' ? '' : 'would be ';
  const byHand = [], skipped = [];
  const work = { roundSets: [], roundDeletes: [], roundMoves: [], startupSets: [] };
  const gone = new Set(); // round ids removed in this run

  // 1. Round corrections
  say(`Funding rounds corrected (${(plan.rounds ?? []).length} on the list)`);
  for (const c of plan.rounds ?? []) {
    const r = rById.get(c.id); const s = r && sById.get(r.startupId);
    if (!r) { skipped.push(`round ${c.startup}: not found`); continue; }
    if (!stillAs(r, c.was)) { skipped.push(`${c.startup} ${r.roundType} ${day(r.announcedAt)}: edited since the list was made`); continue; }
    if (s && owned(s)) { byHand.push(`${s.name}: round ${r.roundType} ${day(r.announcedAt)}: ${c.why}`); continue; }
    const to = { roundType: c.set?.type ?? r.roundType, amountUsd: c.set?.usd != null ? BigInt(Math.round(c.set.usd * 100)) : r.amountUsd, announcedAt: c.set?.date ? new Date(`${c.set.date}T00:00:00Z`) : r.announcedAt, sourceUrl: c.source ?? r.sourceUrl };
    const bits = [];
    if (typeKey(to.roundType) !== typeKey(r.roundType)) bits.push(`${r.roundType} -> ${to.roundType}`);
    if (Number(to.amountUsd ?? 0) !== Number(r.amountUsd ?? 0)) bits.push(`${usd(r.amountUsd)} -> ${usd(to.amountUsd)}`);
    if (day(to.announcedAt) !== day(r.announcedAt)) bits.push(`${day(r.announcedAt)} -> ${day(to.announcedAt)}`);
    if (!bits.length && to.sourceUrl === r.sourceUrl) continue;
    say(`  ${s?.name.trim()} · ${r.roundType} ${day(r.announcedAt)}: ${bits.length ? bits.join(', ') : 'confirmed; source link stored'}${c.sure === false ? '   [likely]' : ''}`);
    work.roundSets.push({ id: r.id, from: plain({ roundType: r.roundType, amountUsd: r.amountUsd, announcedAt: r.announcedAt, sourceUrl: r.sourceUrl }), to: plain(to), raw: to });
  }

  // 2. Second copies of a round
  say(`\nRounds removed: a second copy, or no source found (${(plan.removeRounds ?? []).length} on the list)`);
  for (const c of plan.removeRounds ?? []) {
    const r = rById.get(c.id); const s = r && sById.get(r.startupId);
    if (!r) { skipped.push(`round to remove (${c.startup}): not found (already removed?)`); continue; }
    if (!stillAs(r, c.was)) { skipped.push(`${c.startup} ${r.roundType} ${day(r.announcedAt)}: edited since the list was made`); continue; }
    if (c.keepId && !rById.has(c.keepId)) { skipped.push(`${c.startup}: the round to keep is gone, so this copy stays`); continue; }
    if (s && owned(s)) { byHand.push(`${s.name}: duplicate round ${r.roundType} ${day(r.announcedAt)}`); continue; }
    const [ref] = await prisma.$queryRaw`SELECT (SELECT COUNT(*)::int FROM "SiteAnnouncement" WHERE "fundingRoundId" = ${r.id}) + (SELECT COUNT(*)::int FROM "IndiaAIFundingHighlight" WHERE "fundingRoundId"::text = ${r.id}) AS n`;
    if (ref.n) { byHand.push(`${s?.name}: duplicate round ${r.roundType} ${day(r.announcedAt)} is used in an announcement or highlight`); continue; }
    say(`  ${s?.name.trim()} · ${r.roundType} ${day(r.announcedAt)} ${usd(r.amountUsd)}: ${c.why}`);
    work.roundDeletes.push(plain(Object.fromEntries(ROUND_COLS.map((k) => [k, r[k]])))); gone.add(r.id);
  }

  // 3. Founding years
  say(`\nFounding years corrected (${(plan.foundedYears ?? []).length} on the list)`);
  for (const c of plan.foundedYears ?? []) {
    const s = sBySlug.get(c.slug);
    if (!s || s.deletedAt) { skipped.push(`${c.slug}: not found or hidden`); continue; }
    if (s.foundedYear !== c.from) { if (s.foundedYear !== c.to) skipped.push(`${s.name}: founding year is now ${s.foundedYear}, not ${c.from}`); continue; }
    if (owned(s)) { byHand.push(`${s.name}: founding year ${c.from} -> ${c.to}`); continue; }
    say(`  ${s.name.trim()}: ${c.from} -> ${c.to}${c.sure === false ? '   [likely]' : ''}`);
    work.startupSets.push({ id: s.id, field: 'foundedYear', from: s.foundedYear, to: c.to });
  }

  // 3b. Website addresses and names, from the website check
  say(`\nWebsite addresses corrected (${(plan.websites ?? []).length} on the list)`);
  for (const c of plan.websites ?? []) {
    const s = sBySlug.get(c.slug);
    if (!s || s.deletedAt) { skipped.push(`${c.slug}: not found or hidden`); continue; }
    if (s.websiteUrl !== c.from) { if (s.websiteUrl !== c.to) skipped.push(`${s.name}: website is now ${s.websiteUrl}, not what the list expects`); continue; }
    if (owned(s)) { byHand.push(`${s.name}: website ${c.from} -> ${c.to}`); continue; }
    say(`  ${s.name.trim()}: ${c.from} -> ${c.to}${c.sure === false ? '   [likely]' : ''}`);
    work.startupSets.push({ id: s.id, field: 'websiteUrl', from: s.websiteUrl, to: c.to });
  }
  say(`\nNames corrected (${(plan.names ?? []).length} on the list)`);
  const renamed = new Set();
  for (const c of plan.names ?? []) {
    const s = sBySlug.get(c.slug);
    if (!s || s.deletedAt) { skipped.push(`${c.slug}: not found or hidden`); continue; }
    if (s.name.trim() !== c.from) { if (s.name.trim() !== c.to) skipped.push(`${s.name}: the name is no longer "${c.from}"`); continue; }
    if (owned(s)) { byHand.push(`${s.name}: name -> ${c.to}`); continue; }
    say(`  ${c.from} -> ${c.to}   (${c.why}; the link /startups/${s.slug} stays the same)`);
    work.startupSets.push({ id: s.id, field: 'name', from: s.name, to: c.to }); renamed.add(s.id);
  }

  // 4. Startups listed twice
  say(`\nStartups listed twice, made one (${(plan.mergeStartups ?? []).length} on the list)`);
  const hiding = new Set();
  for (const c of plan.mergeStartups ?? []) {
    const keep = sBySlug.get(c.keep), dup = sBySlug.get(c.hide);
    if (!keep || !dup) { skipped.push(`${c.keep} / ${c.hide}: not found`); continue; }
    if (dup.deletedAt) continue;
    if (keep.deletedAt) { skipped.push(`${c.keep}: the one to keep is hidden`); continue; }
    if (owned(dup) || owned(keep)) { byHand.push(`${keep.name} / ${dup.name}: listed twice, and a founder owns one`); continue; }
    const [use] = await prisma.$queryRaw`SELECT (SELECT COUNT(*)::int FROM "AiTool" WHERE "startupId" = ${dup.id}) AS tools, (SELECT COUNT(*)::int FROM "JobBoardListing" WHERE "startupId" = ${dup.id}) AS jobs,
      (SELECT COUNT(*)::int FROM "Event" WHERE "startupId" = ${dup.id}) AS events, (SELECT COUNT(*)::int FROM "StartupFollow" WHERE "startupId" = ${dup.id}) AS follows, (SELECT COUNT(*)::int FROM "StartupReview" WHERE "startupId" = ${dup.id}) AS reviews`;
    if (use.tools || use.jobs || use.events || use.follows || use.reviews) { byHand.push(`${dup.name} (/startups/${dup.slug}): a copy, but it has ${JSON.stringify(use)}; merge by hand`); continue; }
    // Rounds the kept one does not have move over; the rest stay on the hidden copy, where no page shows them.
    const mine = rounds.filter((r) => r.startupId === keep.id);
    // "Has it already": the same type within 45 days, or the same amount within 45 days under another label
    // (one copy says "Series B", the other "Internal Funding"), or the same type and amount within about a year
    // (the two copies disagree on the date). A round that only may be the same is better left on the hidden copy
    // than shown twice.
    const near = (a, b, days) => Math.abs(new Date(a.announcedAt) - new Date(b.announcedAt)) < days * 86_400_000;
    const sameAmount = (a, b) => Number(a.amountUsd ?? 0) > 0 && Math.abs(Number(a.amountUsd) / Number(b.amountUsd || 1) - 1) < 0.05;
    const sameType = (a, b) => typeKey(a.roundType) === typeKey(b.roundType);
    const extra = rounds.filter((r) => r.startupId === dup.id && !gone.has(r.id) && !mine.some((m) => (sameType(m, r) && near(m, r, 45)) || (sameAmount(m, r) && near(m, r, 45)) || (sameType(m, r) && sameAmount(m, r) && near(m, r, 400))));
    say(`  keep /startups/${keep.slug}, hide /startups/${dup.slug} (its link redirects)${extra.length ? `; ${extra.length} round the kept one lacks moves over: ${extra.map((r) => `${r.roundType} ${day(r.announcedAt)} ${usd(r.amountUsd)}`).join(', ')}` : ''}`);
    for (const r of extra) work.roundMoves.push({ id: r.id, from: dup.id, to: keep.id });
    work.startupSets.push({ id: dup.id, field: 'hidden', from: null, to: true, note: dup.reviewNote, newNote: `Hidden as a second copy of /startups/${keep.slug} (startup data review).` });
    work.startupSets.push({ id: keep.id, field: 'previousSlugs', from: keep.previousSlugs, to: [...new Set([...keep.previousSlugs, dup.slug, ...dup.previousSlugs])] });
    hiding.add(dup.id);
  }

  // 5. Names with stray spaces
  const messy = startups.filter((s) => !s.deletedAt && !hiding.has(s.id) && !renamed.has(s.id) && s.name !== s.name.trim().replace(/\s+/g, ' '));
  say(`\nNames with stray spaces trimmed: ${messy.filter((s) => !owned(s)).length}`);
  for (const s of messy) { if (owned(s)) { byHand.push(`${s.name}: stray spaces in the name`); continue; } work.startupSets.push({ id: s.id, field: 'name', from: s.name, to: s.name.trim().replace(/\s+/g, ' ') }); }

  // 6. Stage behind the latest round (types as they will be after the corrections above)
  const typeAfter = new Map(work.roundSets.map((w) => [w.id, w.to.roundType]));
  const dateAfter = new Map(work.roundSets.map((w) => [w.id, new Date(w.to.announcedAt)]));
  const when = (r) => dateAfter.get(r.id) ?? new Date(r.announcedAt);
  // Startups whose rounds are in doubt (no source found): their stage is not derived from those rounds.
  // The list of them lives in the first list (startup-fixes.json) and holds for every list, so that a later list
  // cannot change a stage that an earlier one deliberately left alone.
  const firstList = JSON.parse(readFileSync(new URL('./startup-fixes.json', import.meta.url), 'utf8'));
  const leaveStage = new Set([...(firstList.leaveStage ?? []), ...(plan.leaveStage ?? [])]);
  const stageRows = [];
  for (const s of startups) {
    if (s.deletedAt || hiding.has(s.id)) continue;
    const list = rounds.filter((r) => r.startupId === s.id && !gone.has(r.id)).sort((a, b) => when(a) - when(b));
    const ranks = list.map((r) => rankOf(typeAfter.get(r.id) ?? r.roundType)).filter(Boolean);
    const top = Math.max(0, ...ranks); const now = STAGE_RANK[s.stage];
    if (!top || now == null || top < now + 2) continue;
    // A round type far out of order (a "Seed" years after a Series C) means the types cannot be trusted yet.
    let peak = 0, disorder = false; for (const k of ranks) { if (k < peak - 1) disorder = true; peak = Math.max(peak, k); }
    if (leaveStage.has(s.slug)) { byHand.push(`${s.name}: stage ${s.stage} left as it is; its rounds have no source yet`); continue; }
    if (disorder) { byHand.push(`${s.name}: stage ${s.stage}, but its rounds are out of order; fix the round types first`); continue; }
    if (owned(s)) { byHand.push(`${s.name}: stage ${s.stage} is behind its latest round (${STAGES[top]})`); continue; }
    stageRows.push(`  ${s.name.trim()}: ${s.stage} -> ${STAGES[top]}`);
    work.startupSets.push({ id: s.id, field: 'stage', from: s.stage, to: STAGES[top] });
  }
  say(`\nStage brought up to the latest round: ${stageRows.length}`); for (const l of stageRows) say(l);

  // 7. Totals (counted as they stand now; the corrections above change a few more)
  const off = startups.filter((s) => { const sum = rounds.filter((r) => r.startupId === s.id).reduce((n, r) => n + Number(r.amountInr ?? 0), 0); return Number(s.totalFundingInr ?? 0) !== sum; });
  say(`\nTotal funding recalculated from the rounds: ${off.length} startups today (more after the corrections above)`);

  if (byHand.length) { say(`\nDecide by hand, not changed (${byHand.length})`); for (const l of byHand) say(`  ${l}`); }
  if (skipped.length) { say(`\nSkipped (${skipped.length})`); for (const l of skipped) say(`  ${l}`); }
  const changes = work.roundSets.length + work.roundDeletes.length + work.roundMoves.length + work.startupSets.length + off.length;
  if (mode !== 'apply') { say(`\n${changes} changes would be made. Nothing was changed.`); process.exit(0); }
  if (!changes) { say('\nNothing to do. Nothing was changed.'); process.exit(0); }

  const undo = { savedAt: new Date().toISOString(), roundsChanged: work.roundSets.map(({ id, from, to }) => ({ id, from, to })), roundsDeleted: work.roundDeletes, roundsMoved: work.roundMoves,
    startupsChanged: work.startupSets, totals: [] };
  mkdirSync(OUT, { recursive: true });
  await prisma.$transaction(async (tx) => {
    for (const w of work.roundSets) await tx.$executeRaw`UPDATE "FundingRound" SET "roundType" = ${w.raw.roundType}, "amountUsd" = ${w.raw.amountUsd}, "announcedAt" = ${w.raw.announcedAt}, "sourceUrl" = ${w.raw.sourceUrl} WHERE id = ${w.id}`;
    for (const r of work.roundDeletes) await tx.$executeRaw`DELETE FROM "FundingRound" WHERE id = ${r.id}`;
    for (const m of work.roundMoves) await tx.$executeRaw`UPDATE "FundingRound" SET "startupId" = ${m.to} WHERE id = ${m.id}`;
    for (const c of work.startupSets) {
      if (c.field === 'name') await tx.$executeRaw`UPDATE "Startup" SET name = ${c.to} WHERE id = ${c.id}`;
      else if (c.field === 'websiteUrl') await tx.$executeRaw`UPDATE "Startup" SET "websiteUrl" = ${c.to} WHERE id = ${c.id}`;
      else if (c.field === 'foundedYear') await tx.$executeRaw`UPDATE "Startup" SET "foundedYear" = ${c.to} WHERE id = ${c.id}`;
      else if (c.field === 'stage') await tx.$executeRaw`UPDATE "Startup" SET stage = ${c.to}::"StartupStage" WHERE id = ${c.id}`;
      else if (c.field === 'hidden') await tx.$executeRaw`UPDATE "Startup" SET "deletedAt" = NOW(), "reviewNote" = ${c.newNote} WHERE id = ${c.id}`;
      else if (c.field === 'previousSlugs') await tx.$executeRaw`UPDATE "Startup" SET "previousSlugs" = ${c.to}::text[] WHERE id = ${c.id}`;
    }
    // Totals last, so they include the corrected rounds. The old values are kept for undo.
    const before = await tx.$queryRaw`SELECT s.id, s."totalFundingInr" AS total FROM "Startup" s WHERE s."totalFundingInr" IS DISTINCT FROM COALESCE((SELECT SUM(fr."amountInr") FROM "FundingRound" fr WHERE fr."startupId" = s.id), 0)::bigint`;
    undo.totals = before.map((t) => ({ id: t.id, from: String(t.total ?? 0) }));
    await recalcTotals(tx);
  }, { timeout: 300_000, maxWait: 30_000 });
  // Saved after the change succeeded (it needs the totals read inside it); an earlier file is kept under a dated name.
  try { renameSync(UNDO_FILE, UNDO_FILE.replace(/\.json$/, `-before-${undo.savedAt.replace(/[:.]/g, '-')}.json`)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  writeFileSync(UNDO_FILE, JSON.stringify(undo), { flag: 'wx' });
  say(`\nDone. ${work.roundSets.length} rounds corrected, ${work.roundDeletes.length} rounds removed, ${work.roundMoves.length} rounds moved, ${work.startupSets.filter((c) => c.field === 'hidden').length} duplicate startups hidden, ${work.startupSets.filter((c) => ['name', 'websiteUrl', 'foundedYear', 'stage'].includes(c.field)).length} startup details corrected, ${undo.totals.length} totals recalculated.`);
  say(`The values before this run are saved in ${UNDO_FILE}`);
  say('To put everything back: ./scripts/startup-fixes.sh undo');
} finally {
  await prisma.$disconnect();
}
