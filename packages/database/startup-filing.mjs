// Files every startup under the standard structure (startup-filing.json). Run through scripts/startup-filing.sh.
//
//   node startup-filing.mjs preview   (default) shows what would change. Changes nothing.
//   node startup-filing.mjs apply     does it, in one step: all of it or none of it.
//   node startup-filing.mjs undo      puts every startup and the category list back.
//
// For each startup on the list it sets three things: the sub-sector it is filed under ("sectorId"), what it builds
// ("aiRole"), and "category", which becomes the name of its main sector. "category" is what the public pages,
// filters and search already read, so they show the new sectors without any other change.
// It also swaps the list the forms offer (StartupBusinessCategory): the 25 sectors are switched on and the old
// values are switched off. Nothing is deleted.
//
// A startup is changed only if its category is still the one the list was made from, so anything edited since
// is left alone and reported. Needs the sectors to exist (scripts/startup-sectors.sh apply).
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const structure = JSON.parse(readFileSync(new URL('./startup-sectors.json', import.meta.url), 'utf8'));
const plan = JSON.parse(readFileSync(process.env.PLAN_FILE || new URL('./startup-filing.json', import.meta.url), 'utf8'));
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }
const OUT = join(homedir(), 'udyaibase-startup-data');
const UNDO_FILE = join(OUT, `filing-undo${process.env.TARGET === 'dev' ? '-dev' : ''}.json`);
const prisma = new PrismaClient();
const say = (s = '') => console.log(s);
const roles = new Set(structure.roles.map((r) => r.slug));

try {
  if (mode === 'undo') {
    let u;
    try { u = JSON.parse(readFileSync(UNDO_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; console.error(`STOP: no saved state found at ${UNDO_FILE}. Nothing changed.`); process.exit(1); }
    let back = 0, left = 0;
    await prisma.$transaction(async (tx) => {
      for (const s of u.startups) {
        // Only a startup that is still as this script left it goes back.
        const n = await tx.$executeRaw`UPDATE "Startup" SET category = ${s.from.category}, "sectorId" = ${s.from.sectorId}, "aiRole" = ${s.from.aiRole}
          WHERE id = ${s.id} AND category IS NOT DISTINCT FROM ${s.to.category} AND "sectorId" IS NOT DISTINCT FROM ${s.to.sectorId}`;
        if (n) back++; else left++;
      }
      for (const c of u.categoryList) await tx.$executeRaw`UPDATE "StartupBusinessCategory" SET "isActive" = ${c.isActive}, "sortOrder" = ${c.sortOrder} WHERE id = ${c.id}`;
      if (u.categoriesAdded.length) await tx.$executeRaw`DELETE FROM "StartupBusinessCategory" WHERE id = ANY(${u.categoriesAdded}::text[])`;
    }, { timeout: 300_000, maxWait: 30_000 });
    say(`Undone: ${back} startups put back, the category list restored${left ? `, ${left} left alone (edited since)` : ''}.`);
    process.exit(0);
  }

  const sectors = await prisma.$queryRaw`SELECT id, name, slug, "parentId", level FROM "StartupSector" WHERE "isActive" = true`;
  if (sectors.length === 0) { console.error('STOP: the sectors do not exist yet. Run ./scripts/startup-sectors.sh apply first. Nothing changed.'); process.exit(1); }
  const bySlug = new Map(sectors.map((s) => [s.slug, s]));
  const byId = new Map(sectors.map((s) => [s.id, s]));
  const startups = await prisma.$queryRaw`SELECT id, name, slug, category, "sectorId", "aiRole", "deletedAt",
      ("ownerId" IS NOT NULL OR "isVerified" OR "claimStatus"::text IN ('CLAIMED', 'VERIFIED')) AS owned FROM "Startup"`;
  const sBySlug = new Map(startups.map((s) => [s.slug, s]));

  const problems = [], skipped = [], work = [], ownedRows = [];
  for (const f of plan.startups) {
    const sub = bySlug.get(f.sub), main = bySlug.get(f.sector);
    if (!sub || !main || sub.level !== 1 || main.level !== 0 || sub.parentId !== main.id) { problems.push(`${f.slug}: "${f.sub}" is not a sub-sector of "${f.sector}"`); continue; }
    if (!roles.has(f.role)) { problems.push(`${f.slug}: unknown AI role "${f.role}"`); continue; }
    const s = sBySlug.get(f.slug);
    if (!s || s.deletedAt) { skipped.push(`${f.slug}: not found or hidden`); continue; }
    const to = { category: main.name, sectorId: sub.id, aiRole: f.role };
    if (s.category === to.category && s.sectorId === to.sectorId && s.aiRole === to.aiRole) continue; // already filed
    if ((s.category ?? '') !== (f.was ?? '') && s.category !== main.name) { skipped.push(`${s.name.trim()}: its category is now "${s.category}", not "${f.was}" as when the list was made`); continue; }
    work.push({ id: s.id, name: s.name.trim(), from: { category: s.category, sectorId: s.sectorId, aiRole: s.aiRole }, to, sub: sub.name, sure: f.sure !== false });
    if (s.owned) ownedRows.push(`${s.name.trim()}: ${s.category ?? '(none)'} -> ${main.name} › ${sub.name}`);
  }
  if (problems.length) { console.error('STOP: the list does not fit the structure. Nothing changed.\n  ' + problems.slice(0, 30).join('\n  ')); process.exit(1); }

  const listed = new Set(plan.startups.map((f) => f.slug));
  const unlisted = startups.filter((s) => !s.deletedAt && !listed.has(s.slug));
  const perMain = new Map();
  for (const w of work) perMain.set(w.to.category, (perMain.get(w.to.category) ?? 0) + 1);
  say(`Startups to file: ${work.length}  (${work.filter((w) => !w.sure).length} marked "likely")\n`);
  for (const m of structure.sectors) if (perMain.get(m.name)) say(`  ${String(perMain.get(m.name)).padStart(4)}  ${m.name}`);
  const moves = new Map();
  for (const w of work) { const k = `${w.from.category ?? '(none)'}  ->  ${w.to.category}`; moves.set(k, (moves.get(k) ?? 0) + 1); }
  say('\nWhere the old categories go (largest first)');
  for (const [k, n] of [...moves].sort((a, b) => b[1] - a[1]).slice(0, 40)) say(`  ${String(n).padStart(4)}  ${k}`);
  if (moves.size > 40) say(`  ... and ${moves.size - 40} smaller groups`);
  const usedSubs = new Set(work.map((w) => w.to.sectorId));
  say(`\nSub-sectors that get at least one startup: ${usedSubs.size} of ${sectors.filter((s) => s.level === 1).length}. The rest stay hidden until used.`);
  if (ownedRows.length) { say(`\nOwned or verified by a founder, filed like the others; please look at these (${ownedRows.length})`); for (const l of ownedRows) say(`  ${l}`); }
  if (unlisted.length) { say(`\nNot on the list, left exactly as they are (${unlisted.length}): for a decision by hand, or added after the list was made`); for (const s of unlisted.slice(0, 15)) say(`  ${s.name.trim()} (${s.category ?? 'no category'})`); }
  if (skipped.length) { say(`\nSkipped (${skipped.length})`); for (const l of skipped.slice(0, 30)) say(`  ${l}`); }

  const catList = await prisma.$queryRaw`SELECT id, name, "sortOrder", "isActive" FROM "StartupBusinessCategory"`;
  const mainNames = structure.sectors.map((m) => m.name);
  const stillUsed = new Set(unlisted.map((s) => s.category).filter(Boolean));
  const toSwitchOff = catList.filter((c) => c.isActive && !mainNames.includes(c.name) && !stillUsed.has(c.name));
  const toAdd = mainNames.filter((n) => !catList.some((c) => c.name === n));
  say(`\nThe list the forms offer: ${toAdd.length} sectors added, ${toSwitchOff.length} old values switched off (not deleted).`);
  if (mode !== 'apply') { say('\nNothing was changed.'); process.exit(0); }
  if (!work.length && !toAdd.length && !toSwitchOff.length) { say('\nEverything is already filed. Nothing was changed.'); process.exit(0); }

  const undo = { savedAt: new Date().toISOString(), startups: work.map(({ id, from, to }) => ({ id, from, to })), categoryList: catList, categoriesAdded: [] };
  await prisma.$transaction(async (tx) => {
    for (const w of work) await tx.$executeRaw`UPDATE "Startup" SET category = ${w.to.category}, "sectorId" = ${w.to.sectorId}, "aiRole" = ${w.to.aiRole} WHERE id = ${w.id}`;
    for (const c of toSwitchOff) await tx.$executeRaw`UPDATE "StartupBusinessCategory" SET "isActive" = false WHERE id = ${c.id}`;
    for (const [i, name] of mainNames.entries()) {
      const have = catList.find((c) => c.name === name);
      if (have) await tx.$executeRaw`UPDATE "StartupBusinessCategory" SET "isActive" = true, "sortOrder" = ${(i + 1) * 10} WHERE id = ${have.id}`;
      else { const [r] = await tx.$queryRaw`INSERT INTO "StartupBusinessCategory" (name, "sortOrder", "isActive") VALUES (${name}, ${(i + 1) * 10}, true) RETURNING id`; undo.categoriesAdded.push(r.id); }
    }
  }, { timeout: 300_000, maxWait: 30_000 });
  mkdirSync(OUT, { recursive: true });
  try { renameSync(UNDO_FILE, UNDO_FILE.replace(/\.json$/, `-before-${undo.savedAt.replace(/[:.]/g, '-')}.json`)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  writeFileSync(UNDO_FILE, JSON.stringify(undo), { flag: 'wx' });
  say(`\nDone. ${work.length} startups filed. The forms now offer the ${mainNames.length} sectors.`);
  say(`The values before this run are saved in ${UNDO_FILE}`);
  say('To put everything back: ./scripts/startup-filing.sh undo');
} finally {
  await prisma.$disconnect();
}
