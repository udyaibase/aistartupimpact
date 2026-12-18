// Creates the standard startup sectors and sub-sectors (startup-sectors.json). Run through scripts/startup-sectors.sh.
//
//   node startup-sectors.mjs preview   (default) shows what would be created. Changes nothing.
//   node startup-sectors.mjs apply     creates what is missing; safe to run again.
//   node startup-sectors.mjs undo      removes the sectors the last apply created, unless a startup is filed there.
//
// It only fills the new "StartupSector" table. No startup is touched: filing the startups is a separate, later
// step with its own list and its own approval. Needs migration 20270103090000_startup_sectors.
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

const plan = JSON.parse(readFileSync(new URL('./startup-sectors.json', import.meta.url), 'utf8'));
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }
const OUT = join(homedir(), 'udyaibase-startup-data');
const UNDO_FILE = join(OUT, `sectors-undo${process.env.TARGET === 'dev' ? '-dev' : ''}.json`);
const prisma = new PrismaClient();
const say = (s = '') => console.log(s);

try {
  const table = await prisma.$queryRaw`SELECT 1 FROM information_schema.tables WHERE table_name = 'StartupSector'`;
  if (table.length === 0) { console.error('STOP: this database does not have the sector table yet.\nRun the database migration first (./scripts/prod-migrate.sh deploy), then run this again. Nothing changed.'); process.exit(1); }

  if (mode === 'undo') {
    let u;
    try { u = JSON.parse(readFileSync(UNDO_FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; console.error(`STOP: no saved state found at ${UNDO_FILE}. Nothing changed.`); process.exit(1); }
    let removed = 0, kept = 0;
    await prisma.$transaction(async (tx) => {
      // Sub-sectors first, then the sectors that are left without any.
      for (const level of [1, 0]) for (const id of u.created) {
        const [r] = await tx.$queryRaw`SELECT level, (SELECT COUNT(*)::int FROM "Startup" WHERE "sectorId" = s.id) AS startups, (SELECT COUNT(*)::int FROM "StartupSector" c WHERE c."parentId" = s.id) AS children FROM "StartupSector" s WHERE s.id = ${id}`;
        if (!r || r.level !== level) continue;
        if (r.startups || r.children) { kept++; continue; }
        await tx.$executeRaw`DELETE FROM "StartupSector" WHERE id = ${id}`; removed++;
      }
    }, { timeout: 120_000 });
    say(`Undone: ${removed} sectors removed${kept ? `, ${kept} kept because startups are filed there` : ''}.`);
    process.exit(0);
  }

  const have = await prisma.$queryRaw`SELECT id, name, slug, "parentId", level FROM "StartupSector"`;
  const bySlug = new Map(have.map((r) => [r.slug, r]));
  const todo = []; // { id, name, slug, description, parentSlug, level, sortOrder }
  plan.sectors.forEach((m, i) => {
    if (!bySlug.has(m.slug)) todo.push({ id: randomUUID(), name: m.name, slug: m.slug, description: m.about, parentSlug: null, level: 0, sortOrder: (i + 1) * 10 });
    m.subs.forEach((s, j) => { if (!bySlug.has(s.slug)) todo.push({ id: randomUUID(), name: s.name, slug: s.slug, description: null, parentSlug: m.slug, level: 1, sortOrder: (j + 1) * 10 }); });
  });
  const mains = todo.filter((t) => t.level === 0), subs = todo.filter((t) => t.level === 1);
  const total = plan.sectors.reduce((n, m) => n + 1 + m.subs.length, 0);
  say(`The structure has ${plan.sectors.length} sectors and ${total - plan.sectors.length} sub-sectors. ${have.length} are in the database already.`);
  say(`\nSectors to create (${mains.length})`);
  for (const m of mains) say(`  + ${m.name}`);
  say(`\nSub-sectors to create (${subs.length})`);
  for (const m of plan.sectors) { const l = subs.filter((s) => s.parentSlug === m.slug); if (l.length) say(`  ${m.name}: ${l.map((s) => s.name).join(', ')}`); }
  say(`\nAI roles (kept in the list file, not in a table): ${plan.roles.map((r) => r.name).join(' · ')}`);
  if (mode !== 'apply') { say(`\n${todo.length} would be created. No startup is touched. Nothing was changed.`); process.exit(0); }
  if (!todo.length) { say('\nThe structure is already in place. Nothing was changed.'); process.exit(0); }

  const ids = new Map([...have.map((r) => [r.slug, r.id]), ...todo.map((t) => [t.slug, t.id])]);
  await prisma.$transaction(async (tx) => {
    for (const t of [...mains, ...subs]) {
      await tx.$executeRaw`INSERT INTO "StartupSector" (id, name, slug, description, "parentId", level, "sortOrder", "isActive", "createdAt")
        VALUES (${t.id}, ${t.name}, ${t.slug}, ${t.description}, ${t.parentSlug ? ids.get(t.parentSlug) : null}, ${t.level}, ${t.sortOrder}, true, NOW())`;
    }
  }, { timeout: 120_000 });
  mkdirSync(OUT, { recursive: true });
  const undo = { savedAt: new Date().toISOString(), created: todo.map((t) => t.id) };
  try { renameSync(UNDO_FILE, UNDO_FILE.replace(/\.json$/, `-before-${undo.savedAt.replace(/[:.]/g, '-')}.json`)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  writeFileSync(UNDO_FILE, JSON.stringify(undo), { flag: 'wx' });
  say(`\nDone. ${mains.length} sectors and ${subs.length} sub-sectors created. No startup was touched.`);
  say('To remove them again: ./scripts/startup-sectors.sh undo');
} finally {
  await prisma.$disconnect();
}
