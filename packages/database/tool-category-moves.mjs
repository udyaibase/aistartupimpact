// Moves AI tools that are filed under the wrong category, and creates the categories they move to.
//
//   node tool-category-moves.mjs preview   (default) shows what would happen. Changes nothing.
//   node tool-category-moves.mjs apply     does it.
//   node tool-category-moves.mjs undo      moves every tool back and removes the new categories if they are empty.
//
// The list is tool-category-moves.json: each move names where the tool is now and where it goes, as
// "Main category > Subcategory". A tool is moved only if it is still where the list says it is, so a tool that
// someone has since re-filed by hand is left alone. Run it through scripts/tool-categories.sh.
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// PLAN_FILE points at another list, for a trial run on the dev database.
const plan = JSON.parse(readFileSync(process.env.PLAN_FILE || new URL('./tool-category-moves.json', import.meta.url), 'utf8'));
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }
// A smaller list can be tried: ONLY="slug-a,slug-b".
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',').map((s) => s.trim())) : null;
const moves = plan.moves.filter((m) => !only || only.has(m.slug));

const prisma = new PrismaClient();

/** Every category, findable as "Main > Subcategory" (and a main category by its own name). */
async function categories(db) {
  const all = await db.toolCategory.findMany({ select: { id: true, name: true, slug: true, parentId: true, level: true, sortOrder: true } });
  const byId = new Map(all.map((c) => [c.id, c]));
  const byPath = new Map();
  for (const c of all) byPath.set(c.parentId ? `${byId.get(c.parentId)?.name} > ${c.name}` : c.name, c);
  return { all, byId, byPath };
}
const pathOf = (cat, byId) => (cat.parentId ? `${byId.get(cat.parentId)?.name} > ${cat.name}` : cat.name);

/** The shown counts: a subcategory counts its listed tools, a main category adds up its subcategories. */
async function recount(db) {
  await db.$executeRaw`UPDATE "ToolCategory" tc SET "toolCount" = (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = tc.id AND t."deletedAt" IS NULL) WHERE tc.level = 1`;
  // A main category also counts any tool filed straight under it, so no count can drop to zero by mistake.
  await db.$executeRaw`UPDATE "ToolCategory" p SET "toolCount" = (SELECT COALESCE(SUM(c."toolCount"), 0)::int FROM "ToolCategory" c WHERE c."parentId" = p.id)
    + (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = p.id AND t."deletedAt" IS NULL) WHERE p.level = 0`;
}

let done = 0, skipped = 0;
try {
  const cats = await categories(prisma);
  const newPaths = new Set(plan.newCategories.map((n) => (n.parent ? `${n.parent} > ${n.name}` : n.name)));

  if (mode === 'undo') {
    for (const m of moves) {
      const tool = await prisma.aiTool.findUnique({ where: { slug: m.slug }, select: { id: true, name: true, categoryId: true } });
      const back = cats.byPath.get(m.from);
      const now = tool && cats.byId.get(tool.categoryId);
      if (!tool || !back || !now || pathOf(now, cats.byId) !== m.to) { skipped++; continue; }
      await prisma.aiTool.update({ where: { id: tool.id }, data: { categoryId: back.id } });
      console.log(`  moved back  ${tool.name}  ->  ${m.from}`);
      done++;
    }
    // New categories go only when nothing is filed under them any more. Subcategories first, then the main one.
    for (const n of [...plan.newCategories].sort((a, b) => (a.parent ? 0 : 1) - (b.parent ? 0 : 1))) {
      const cat = await prisma.toolCategory.findUnique({ where: { slug: n.slug }, select: { id: true } });
      if (!cat) continue;
      const [tools, children, interests] = await Promise.all([
        prisma.aiTool.count({ where: { categoryId: cat.id } }),
        prisma.toolCategory.count({ where: { parentId: cat.id } }),
        // A reader may have picked the new category as an interest: then it stays, so their choice is not lost.
        prisma.webUserInterest.count({ where: { categoryId: cat.id } }),
      ]);
      if (tools || children || interests) { console.log(`  kept category "${n.name}" (it is in use)`); continue; }
      await prisma.toolCategory.delete({ where: { id: cat.id } });
      console.log(`  removed category "${n.name}"`);
    }
    await recount(prisma);
    console.log(`\n${done} tools moved back, ${skipped} left alone (not where this script put them).`);
  } else {
    // 1. Categories that do not exist yet.
    const missing = plan.newCategories.filter((n) => !cats.all.some((c) => c.slug === n.slug));
    for (const n of plan.newCategories) {
      console.log(missing.includes(n) ? `  ${mode === 'apply' ? 'created' : 'would create'} category  ${n.parent ? `${n.parent} > ` : ''}${n.name}` : `  category exists  ${n.parent ? `${n.parent} > ` : ''}${n.name}`);
    }
    for (const n of plan.newCategories) if (n.parent && !newPaths.has(n.parent) && !cats.byPath.has(n.parent)) { console.error(`STOP: main category "${n.parent}" was not found. Nothing changed.`); process.exit(1); }

    // 2. Check every move before anything is written.
    const ready = [];
    for (const m of moves) {
      const tool = await prisma.aiTool.findUnique({ where: { slug: m.slug }, select: { id: true, name: true, categoryId: true, deletedAt: true } });
      const now = tool && cats.byId.get(tool.categoryId);
      const nowPath = now ? pathOf(now, cats.byId) : null;
      let why = '';
      if (!tool) why = 'not found';
      else if (tool.deletedAt) why = 'the listing is deleted';
      else if (nowPath === m.to) why = 'already there';
      else if (nowPath !== m.from) why = `it is now in "${nowPath}", not where the list says`;
      else if (!cats.byPath.has(m.to) && !newPaths.has(m.to)) why = `the category "${m.to}" does not exist`;
      if (why) { if (why !== 'already there') console.log(`  SKIPPED  ${m.name} (${m.slug}): ${why}`); skipped++; continue; }
      ready.push({ m, tool });
    }
    const byTo = new Map();
    for (const r of ready) byTo.set(r.m.to, [...(byTo.get(r.m.to) ?? []), r]);
    for (const [to, list] of [...byTo].sort((a, b) => a[0].localeCompare(b[0]))) {
      console.log(`\n  ${to}  (${list.length})`);
      for (const { m } of list) console.log(`     ${mode === 'apply' ? 'moved' : 'would move'}  ${m.name}   from  ${m.from.split(' > ').pop()}${m.sure ? '' : '   [likely]'}`);
    }
    done = ready.length;

    if (mode === 'apply') {
      await prisma.$transaction(async (tx) => {
        const ids = new Map();
        for (const n of plan.newCategories.filter((x) => !x.parent)) {
          const have = await tx.toolCategory.findUnique({ where: { slug: n.slug } });
          const first = await tx.toolCategory.aggregate({ where: { level: 0 }, _min: { sortOrder: true } });
          const row = have ?? await tx.toolCategory.create({ data: { id: randomUUID(), name: n.name, slug: n.slug, description: n.description, icon: n.icon ?? null, level: 0, sortOrder: n.first ? (first._min.sortOrder ?? 1) - 1 : 999, isActive: true } });
          ids.set(n.name, row.id);
        }
        for (const n of plan.newCategories.filter((x) => x.parent)) {
          const parentId = ids.get(n.parent) ?? (await tx.toolCategory.findFirst({ where: { name: n.parent, level: 0 }, select: { id: true } }))?.id;
          if (!parentId) throw new Error(`Main category "${n.parent}" was not found`);
          const have = await tx.toolCategory.findUnique({ where: { slug: n.slug } });
          if (have) continue;
          const last = await tx.toolCategory.aggregate({ where: { parentId }, _max: { sortOrder: true } });
          await tx.toolCategory.create({ data: { id: randomUUID(), name: n.name, slug: n.slug, description: n.description, parentId, level: 1, sortOrder: (last._max.sortOrder ?? 0) + 1, isActive: true } });
        }
        const fresh = await categories(tx);
        for (const { m, tool } of ready) {
          const to = fresh.byPath.get(m.to);
          if (!to) throw new Error(`Category "${m.to}" was not found`);
          await tx.aiTool.update({ where: { id: tool.id }, data: { categoryId: to.id } });
        }
        await recount(tx);
      }, { timeout: 120_000, maxWait: 20_000 });
    }
    console.log(mode === 'apply'
      ? `\n${done} tools moved, ${skipped} skipped. To put them back: ./scripts/tool-categories.sh ${process.env.PLAN_FILE ? 'second ' : ''}undo`
      : `\n${done} tools would move, ${skipped} skipped. Nothing was changed.`);
  }
} finally {
  await prisma.$disconnect();
}
