// Puts the AI tool categories into the standard structure in tool-category-structure.json.
//
//   node tool-category-structure.mjs preview   (default) shows what would happen. Changes nothing.
//   node tool-category-structure.mjs apply     does it, in one step: all of it or none of it.
//   node tool-category-structure.mjs undo      puts every category and every moved tool back.
//
// What it does: creates the main categories and subcategories that do not exist yet, renames and re-orders the
// ones that do, moves subcategories to their new main category, folds a category that meant the same thing as
// another into that one (its tools and its readers' interests move, its link redirects), and switches off the
// main categories that are no longer used (their link redirects). No category and no tool is deleted.
//
// A category keeps its link. Before "apply" writes anything it saves the present state to a file outside the
// repository; "undo" reads that file. Run it through scripts/tool-structure.sh.
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join } from 'node:path';

const plan = JSON.parse(readFileSync(process.env.PLAN_FILE || new URL('./tool-category-structure.json', import.meta.url), 'utf8'));
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }
const OUT = join(homedir(), 'udyaibase-tool-sites');
const UNDO_FILE = join(OUT, `category-structure-undo${process.env.TARGET === 'dev' ? '-dev' : ''}.json`);

const prisma = new PrismaClient();
const say = (s = '') => console.log(s);

async function load(db) {
  return db.$queryRaw`SELECT id, name, slug, "previousSlugs", description, icon, "parentId", level, "sortOrder", "isActive" FROM "ToolCategory"`;
}
/** The shown counts: a subcategory counts its listed tools, a main category adds up its subcategories. */
async function recount(db) {
  await db.$executeRaw`UPDATE "ToolCategory" tc SET "toolCount" = (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = tc.id AND t."deletedAt" IS NULL) WHERE tc.level = 1`;
  await db.$executeRaw`UPDATE "ToolCategory" p SET "toolCount" = (SELECT COALESCE(SUM(c."toolCount"), 0)::int FROM "ToolCategory" c WHERE c."parentId" = p.id AND c."isActive" = true)
    + (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = p.id AND t."deletedAt" IS NULL) WHERE p.level = 0`;
}

try {
  const col = await prisma.$queryRaw`SELECT 1 FROM information_schema.columns WHERE table_name = 'ToolCategory' AND column_name = 'previousSlugs'`;
  if (col.length === 0) {
    console.error('STOP: this database does not have the "old links" field yet.\nRun the database migration first (./scripts/prod-migrate.sh), then run this again. Nothing changed.');
    process.exit(1);
  }

  if (mode === 'undo') {
    let saved;
    try { saved = JSON.parse(readFileSync(UNDO_FILE, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') throw e; console.error(`STOP: no saved state found at ${UNDO_FILE}. Nothing changed.`); process.exit(1); }
    const was = new Map(saved.categories.map((c) => [c.id, c]));
    let tools = 0, cats = 0, removed = 0, kept = 0, interests = 0;
    await prisma.$transaction(async (tx) => {
      // 1. Tools go back, but only the ones still where this script put them.
      for (const g of saved.toolMoves) {
        tools += await tx.$executeRaw`UPDATE "AiTool" SET "categoryId" = ${g.from} WHERE "categoryId" = ${g.to} AND id = ANY(${g.ids}::text[])`;
      }
      // 2. Readers' interests go back.
      for (const i of saved.interestMoves) {
        await tx.$executeRaw`INSERT INTO "WebUserInterest" ("userId", "categoryId") VALUES (${i.userId}, ${i.from}) ON CONFLICT DO NOTHING`;
        if (!i.hadTo) await tx.$executeRaw`DELETE FROM "WebUserInterest" WHERE "userId" = ${i.userId} AND "categoryId" = ${i.to}`;
        interests++;
      }
      // 3. Categories get their saved name, link, place and state. Links are freed first so none can clash.
      const now = await load(tx);
      for (const c of now) if (was.has(c.id) && was.get(c.id).slug !== c.slug) await tx.$executeRaw`UPDATE "ToolCategory" SET slug = ${'undo-' + c.id} WHERE id = ${c.id}`;
      for (const c of now) {
        const w = was.get(c.id);
        if (!w) continue;
        await tx.$executeRaw`UPDATE "ToolCategory" SET name = ${w.name}, slug = ${w.slug}, "previousSlugs" = ${w.previousSlugs}::text[], "parentId" = ${w.parentId}, level = ${w.level}, "sortOrder" = ${w.sortOrder}, "isActive" = ${w.isActive} WHERE id = ${c.id}`;
        cats++;
      }
      // 4. Categories this script created go, unless something has been filed under them since. Subcategories first.
      const made = now.filter((c) => !was.has(c.id) && saved.created.includes(c.id)).sort((a, b) => b.level - a.level);
      for (const c of made) {
        const [u] = await tx.$queryRaw`SELECT (SELECT COUNT(*)::int FROM "AiTool" WHERE "categoryId" = ${c.id}) AS tools,
          (SELECT COUNT(*)::int FROM "ToolCategory" WHERE "parentId" = ${c.id}) AS children,
          (SELECT COUNT(*)::int FROM "WebUserInterest" WHERE "categoryId" = ${c.id}) AS interests`;
        if (u.tools || u.children || u.interests) { say(`  kept "${c.name}" (it is in use now)`); kept++; continue; }
        await tx.$executeRaw`DELETE FROM "ToolCategory" WHERE id = ${c.id}`;
        removed++;
      }
      await recount(tx);
    }, { timeout: 300_000, maxWait: 30_000 });
    say(`Undone: ${cats} categories put back, ${tools} tools moved back, ${interests} reader interests moved back, ${removed} new categories removed${kept ? `, ${kept} kept because they are in use` : ''}.`);
    process.exit(0);
  }

  // ---- preview / apply ----
  const all = await load(prisma);
  const bySlug = new Map(all.map((c) => [c.slug, c]));
  const byId = new Map(all.map((c) => [c.id, c]));
  const toolRows = await prisma.$queryRaw`SELECT "categoryId", COUNT(*) FILTER (WHERE "deletedAt" IS NULL AND status IN ('APPROVED', 'FEATURED'))::int AS shown, COUNT(*)::int AS total FROM "AiTool" GROUP BY 1`;
  const shown = new Map(toolRows.map((r) => [r.categoryId, r.shown]));
  const total = new Map(toolRows.map((r) => [r.categoryId, r.total]));

  const problems = [];
  const mainSlugs = new Set(plan.mains.map((m) => m.slug));
  const seen = new Set();
  // What each main category and subcategory in the plan is today: an existing row, or nothing yet.
  const mains = plan.mains.map((m, i) => {
    const row = bySlug.get(m.slug);
    if (row && row.level !== 0) problems.push(`"${m.slug}" is the link of a subcategory, but the plan uses it for the main category "${m.name}"`);
    if (row) seen.add(row.id);
    return { ...m, row, sortOrder: (i + 1) * 10 };
  });
  const order = new Map();
  const subs = plan.subs.map((s) => {
    if (!mainSlugs.has(s.main)) problems.push(`"${s.name}" names a main category that is not in the plan: ${s.main}`);
    const row = bySlug.get(s.slug) ?? (s.from ? bySlug.get(s.from) : undefined);
    if (row && row.level === 0) problems.push(`"${s.slug}" is the link of a main category, but the plan uses it for the subcategory "${s.name}"`);
    if (row && seen.has(row.id)) problems.push(`"${s.slug}" is used twice in the plan`);
    if (row) seen.add(row.id);
    const absorbs = (s.absorbs ?? []).map((a) => bySlug.get(a.slug)).filter((r) => r && r.isActive && r.id !== row?.id);
    for (const a of absorbs) { if (seen.has(a.id)) problems.push(`"${a.slug}" is used twice in the plan`); seen.add(a.id); }
    const n = (order.get(s.main) ?? 0) + 1; order.set(s.main, n);
    return { ...s, row, absorbs, sortOrder: n * 10 };
  });
  const retire = plan.retire.map((r) => ({ ...r, row: bySlug.get(r.slug) })).filter((r) => r.row && r.row.isActive);
  for (const r of retire) {
    seen.add(r.row.id);
    if (!plan.subs.some((s) => s.slug === r.to) && !mainSlugs.has(r.to)) problems.push(`"${r.slug}" is to lead to "${r.to}", which is not in the plan`);
  }
  if (problems.length) { console.error('STOP: the plan does not fit this database. Nothing changed.\n  ' + problems.join('\n  ')); process.exit(1); }

  const parentName = (c) => (c.parentId ? byId.get(c.parentId)?.name : null);
  const planMainName = new Map(plan.mains.map((m) => [m.slug, m.name]));
  const newMains = mains.filter((m) => !m.row);
  const renamedMains = mains.filter((m) => m.row && m.row.name !== m.name);
  const newSubs = subs.filter((s) => !s.row);
  const renamedSubs = subs.filter((s) => s.row && s.row.name !== s.name);
  const movedSubs = subs.filter((s) => s.row && byId.get(s.row.parentId)?.slug !== s.main);
  const merges = subs.filter((s) => s.absorbs.length);
  const outside = all.filter((c) => c.isActive && !seen.has(c.id));
  const did = mode === 'apply' ? '' : 'would be ';

  say(`New main categories (${newMains.length})`);
  for (const m of newMains) say(`  + ${m.name}`);
  say(`\nMain categories with a new name (${renamedMains.length})`);
  for (const m of renamedMains) say(`  ${m.row.name}  ->  ${m.name}`);
  say(`\nSubcategories that become one, because they meant the same thing (${merges.length})`);
  for (const s of merges) say(`  ${s.name}  <-  ${[s.row, ...s.absorbs].filter(Boolean).map((r) => `${r.name} [${parentName(r)}] (${total.get(r.id) ?? 0} tools)`).join('  +  ')}`);
  say(`\nSubcategories that move to another main category (${movedSubs.length})`);
  for (const s of movedSubs) say(`  ${s.row.name}:  ${parentName(s.row)}  ->  ${planMainName.get(s.main)}${s.row.name !== s.name ? `   (new name: ${s.name})` : ''}`);
  say(`\nSubcategories with a new name, same place (${renamedSubs.filter((s) => !movedSubs.includes(s)).length})`);
  for (const s of renamedSubs.filter((x) => !movedSubs.includes(x))) say(`  ${s.row.name}  ->  ${s.name}`);
  say(`\nNew subcategories (${newSubs.length}). Hidden until a tool is filed under them.`);
  for (const m of mains) { const l = newSubs.filter((s) => s.main === m.slug); if (l.length) say(`  ${m.name}: ${l.map((s) => s.name).join(', ')}`); }
  say(`\nMain categories switched off; their link leads to the new place (${retire.length})`);
  for (const r of retire) say(`  ${r.row.name}  ->  /tools/category/${r.to}`);
  if (outside.length) {
    say(`\nNot in the plan, left exactly as they are (${outside.length})`);
    for (const c of outside) say(`  ${c.name}${parentName(c) ? ` [${parentName(c)}]` : ''}`);
  }
  const emptyAfter = subs.filter((s) => [s.row, ...s.absorbs].filter(Boolean).reduce((n, r) => n + (shown.get(r.id) ?? 0), 0) === 0).length;
  say(`\nResult: ${mains.length} main categories, ${subs.length} subcategories (${subs.length - emptyAfter} shown, ${emptyAfter} hidden until used).`);

  if (mode !== 'apply') { say('\nNothing was changed.'); process.exit(0); }
  const sortOnly = mains.filter((m) => m.row && m.row.sortOrder !== m.sortOrder).length + subs.filter((s) => s.row && s.row.sortOrder !== s.sortOrder).length;
  if (!newMains.length && !renamedMains.length && !newSubs.length && !renamedSubs.length && !movedSubs.length && !merges.length && !retire.length && !sortOnly) {
    say('\nThe structure is already in place. Nothing to do, nothing was changed.'); process.exit(0);
  }

  // Save the present state first: this file is what "undo" reads.
  const undo = { savedAt: new Date().toISOString(), categories: all, created: [], toolMoves: [], interestMoves: [] };
  for (const s of subs) for (const a of s.absorbs) if (!s.row) { console.error(`STOP: "${s.name}" has nothing to fold "${a.name}" into. Nothing changed.`); process.exit(1); }
  const ids = new Map(); // link -> id, for rows that exist and rows about to be made
  for (const m of mains) { const id = m.row?.id ?? randomUUID(); ids.set(m.slug, id); if (!m.row) undo.created.push(id); }
  for (const s of subs) { const id = s.row?.id ?? randomUUID(); ids.set(s.slug, id); if (!s.row) undo.created.push(id); }
  for (const s of subs) for (const a of s.absorbs) {
    const t = await prisma.$queryRaw`SELECT id FROM "AiTool" WHERE "categoryId" = ${a.id}`;
    if (t.length) undo.toolMoves.push({ from: a.id, to: s.row.id, ids: t.map((x) => x.id) });
  }
  const interestPlan = [...subs.flatMap((s) => s.absorbs.map((a) => ({ from: a.id, to: s.row.id }))),
    ...retire.map((r) => ({ from: r.row.id, to: mainSlugs.has(r.to) ? ids.get(r.to) : ids.get(plan.subs.find((s) => s.slug === r.to).main) }))];
  for (const p of interestPlan) {
    const rows = await prisma.$queryRaw`SELECT i."userId", EXISTS (SELECT 1 FROM "WebUserInterest" j WHERE j."userId" = i."userId" AND j."categoryId" = ${p.to}) AS "hadTo" FROM "WebUserInterest" i WHERE i."categoryId" = ${p.from}`;
    for (const r of rows) undo.interestMoves.push({ userId: r.userId, from: p.from, to: p.to, hadTo: r.hadTo });
  }
  mkdirSync(OUT, { recursive: true });
  // An earlier saved state is never overwritten: it is kept under a dated name, so the first "before" is not lost.
  // (Renamed without looking first: a missing file is simply nothing to keep.)
  try { renameSync(UNDO_FILE, UNDO_FILE.replace(/\.json$/, `-before-${undo.savedAt.replace(/[:.]/g, '-')}.json`)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  // 'wx': fails rather than overwrite, should a file appear in between.
  writeFileSync(UNDO_FILE, JSON.stringify(undo), { flag: 'wx' });

  await prisma.$transaction(async (tx) => {
    for (const m of mains) {
      if (!m.row) await tx.$executeRaw`INSERT INTO "ToolCategory" (id, name, slug, description, icon, level, "sortOrder", "isActive", "toolCount", "createdAt") VALUES (${ids.get(m.slug)}, ${m.name}, ${m.slug}, ${m.about ?? null}, ${m.icon ?? null}, 0, ${m.sortOrder}, true, 0, NOW())`;
      else if (m.row.name !== m.name || m.row.sortOrder !== m.sortOrder || !m.row.isActive) await tx.$executeRaw`UPDATE "ToolCategory" SET name = ${m.name}, "sortOrder" = ${m.sortOrder}, "isActive" = true WHERE id = ${m.row.id}`;
    }
    for (const s of subs) {
      const parentId = ids.get(s.main);
      if (!s.row) { await tx.$executeRaw`INSERT INTO "ToolCategory" (id, name, slug, "parentId", level, "sortOrder", "isActive", "toolCount", "createdAt") VALUES (${ids.get(s.slug)}, ${s.name}, ${s.slug}, ${parentId}, 1, ${s.sortOrder}, true, 0, NOW())`; continue; }
      // The links this category answers to from now on: its own old one if the link changes, and each folded one.
      const old = [...new Set([...s.row.previousSlugs, ...(s.row.slug !== s.slug ? [s.row.slug] : []), ...s.absorbs.map((a) => a.slug)])].filter((x) => x !== s.slug);
      const r = s.row;
      if (r.name !== s.name || r.slug !== s.slug || r.parentId !== parentId || r.level !== 1 || r.sortOrder !== s.sortOrder || !r.isActive || old.length !== r.previousSlugs.length)
        await tx.$executeRaw`UPDATE "ToolCategory" SET name = ${s.name}, slug = ${s.slug}, "previousSlugs" = ${old}::text[], "parentId" = ${parentId}, level = 1, "sortOrder" = ${s.sortOrder}, "isActive" = true WHERE id = ${r.id}`;
      for (const a of s.absorbs) {
        await tx.$executeRaw`UPDATE "AiTool" SET "categoryId" = ${r.id} WHERE "categoryId" = ${a.id}`;
        await tx.$executeRaw`UPDATE "ToolCategory" SET "isActive" = false WHERE id = ${a.id}`;
      }
    }
    for (const p of interestPlan) {
      await tx.$executeRaw`INSERT INTO "WebUserInterest" ("userId", "categoryId") SELECT "userId", ${p.to} FROM "WebUserInterest" WHERE "categoryId" = ${p.from} ON CONFLICT DO NOTHING`;
      await tx.$executeRaw`DELETE FROM "WebUserInterest" WHERE "categoryId" = ${p.from}`;
    }
    for (const r of retire) {
      const [u] = await tx.$queryRaw`SELECT (SELECT COUNT(*)::int FROM "AiTool" WHERE "categoryId" = ${r.row.id}) AS tools,
        (SELECT COUNT(*)::int FROM "ToolCategory" WHERE "parentId" = ${r.row.id} AND "isActive" = true) AS children`;
      if (u.tools || u.children) { say(`  NOTE: "${r.row.name}" stays on: ${u.tools} tools and ${u.children} subcategories are still filed under it.`); continue; }
      await tx.$executeRaw`UPDATE "ToolCategory" SET "isActive" = false WHERE id = ${r.row.id}`;
      await tx.$executeRaw`UPDATE "ToolCategory" SET "previousSlugs" = array_append("previousSlugs", ${r.slug}) WHERE id = ${ids.get(r.to)} AND NOT (${r.slug} = ANY("previousSlugs"))`;
    }
    await recount(tx);
  }, { timeout: 300_000, maxWait: 30_000 });

  const moved = undo.toolMoves.reduce((n, g) => n + g.ids.length, 0);
  say(`\nDone. ${undo.created.length} categories created, ${moved} tools moved into the category that replaced theirs, ${undo.interestMoves.length} reader interests moved.`);
  say(`The state before this run is saved in ${UNDO_FILE}`);
  say('To put everything back: ./scripts/tool-structure.sh undo');
} finally {
  await prisma.$disconnect();
}
