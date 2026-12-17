// Hides tools whose website is dead. The list comes from the website check (tool-websites.mjs).
//
//   node tool-dead-remove.mjs list      writes the list of dead websites to remove-list.txt. No database. Changes nothing.
//   node tool-dead-remove.mjs preview   (default) shows what "apply" would do. Changes nothing.
//   node tool-dead-remove.mjs apply     hides the tools on the list.
//   node tool-dead-remove.mjs undo      puts back every tool this script hid.
//
// "Dead" here means: on its last two visits the website's domain did not exist, was parked or suspended, or its
// page was gone. A site that only failed to answer, or gave a server error, is NOT on the list: it may be back
// tomorrow. The list is a plain text file you can open and edit: delete a line to keep that tool.
//
// Hiding is what the Delete button in admin does (deletedAt is set). Nothing is erased, and undo brings it back.
// A tool that a founder owns, or that is on a paid tier, is never hidden by this script.
import { PrismaClient } from '@prisma/client';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

// Sites where a tool is one page of a much larger site: a missing page there says nothing about the site.
const BIG_SITES = ['vimeo.com', 'youtube.com', 'google.com', 'microsoft.com', 'adobe.com'];
const DIR = process.env.SITES_DIR || `${process.env.HOME}/udyaibase-tool-sites`;
// The same steps also remove listings that are not AI tools at all (KIND=not-tools): another list, another note.
const KIND = process.env.KIND === 'not-tools' ? 'not-tools' : 'dead';
const LIST = KIND === 'dead' ? `${DIR}/remove-list.txt` : `${DIR}/not-tools-list.txt`;
const DEAD = { NO_DOMAIN: 'the domain does not exist any more', PARKED: 'the domain is parked or for sale', SUSPENDED: 'the hosting account is suspended', NOT_FOUND: 'the website says the page is gone' };
const MARK = KIND === 'dead' ? 'Removed: website is dead. ' : 'Removed: not an AI tool. ';
const UNDO_HINT = KIND === 'dead' ? './scripts/tool-websites.sh undo' : './scripts/tool-not-tools.sh undo';
const mode = process.argv[2] || 'preview';

/** The not-a-tool list. Sure ones are on; judgment calls start with "#?" and stay off until that mark is deleted. */
function makeNotToolsList() {
  const plan = JSON.parse(readFileSync(new URL('./tool-not-tools.json', import.meta.url), 'utf8'));
  const lines = [
    '# Listings that are not usable AI software tools. Every line WITHOUT a # in front will be removed.',
    '# Delete a line to keep that listing. Lines starting with "#?" are judgment calls: they are OFF.',
    '# To switch one on, delete the "#? " at its start.',
    '# slug | name | kind | why',
  ];
  let on = 0, off = 0;
  for (const kind of [...new Set(plan.items.map((i) => i.kind))]) {
    lines.push('', `# ── ${kind} ──`);
    for (const i of plan.items.filter((x) => x.kind === kind)) {
      lines.push(`${i.sure ? '' : '#? '}${i.slug} | ${i.name} | ${i.kind} | ${i.why}`);
      if (i.sure) on++; else off++;
    }
  }
  mkdirSync(DIR, { recursive: true });
  writeFileSync(LIST, `${lines.join('\n')}\n`);
  console.log(lines.slice(4).join('\n'));
  console.log(`\n${on} listings are on the list. ${off} judgment calls are off (marked "#?").`);
  console.log(`Saved to ${LIST}`);
  console.log('Nothing was changed. Open the file to switch any line on or off.');
}

function makeList() {
  const tools = JSON.parse(readFileSync(`${DIR}/tools.json`, 'utf8'));
  const visits = new Map();
  for (const line of readFileSync(`${DIR}/results.jsonl`, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(line); visits.set(r.slug, [...(visits.get(r.slug) ?? []), r]); }
  const lines = ['# Tools whose website was dead on its last two visits. Delete a line to keep that tool.', '# slug | name | website | why | visits'];
  let n = 0;
  const held = [];
  for (const t of tools) {
    const v = visits.get(t.slug) ?? [];
    const [a, b] = v.slice(-2);
    if (!a || !b || !DEAD[a.verdict] || !DEAD[b.verdict]) continue;
    // A page that is gone on a deeper address ("site.com/campaigns/") may only be a wrong link on a live site.
    let deep = false;
    try { const host = new URL(/^https?:/i.test(t.websiteUrl) ? t.websiteUrl : `https://${t.websiteUrl}`).hostname.toLowerCase(); deep = new URL(/^https?:/i.test(t.websiteUrl) ? t.websiteUrl : `https://${t.websiteUrl}`).pathname.replace(/\/+$/, '').split('/').filter(Boolean).length > 1 || BIG_SITES.some((h) => host === h || host.endsWith(`.${h}`)); } catch { /* not a web address */ }
    if (b.verdict === 'NOT_FOUND' && deep) { held.push(`${t.name} (${t.websiteUrl}): page gone, but the site itself may be fine. Fix the link instead.`); continue; }
    if (t.owned || t.tier !== 'FREE') { held.push(`${t.name}: ${t.owned ? 'a founder owns it' : `paid tier ${t.tier}`}. Decide this one by hand.`); continue; }
    lines.push(`${t.slug} | ${t.name} | ${t.websiteUrl} | ${DEAD[b.verdict]} | ${v.length}`);
    n++;
  }
  writeFileSync(LIST, `${lines.join('\n')}\n`);
  console.log(lines.slice(2).map((l) => `  ${l}`).join('\n'));
  if (held.length) console.log(`\nNot put on the list:\n${held.map((h) => `  ${h}`).join('\n')}`);
  console.log(`\n${n} tools written to ${LIST}`);
  console.log('Nothing was changed. Open the file to remove any line you do not agree with.');
}

const readList = () => readFileSync(LIST, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => { const [slug, name, third, fourth] = l.split('|').map((x) => x.trim()); return { slug, name, why: KIND === 'dead' ? fourth : third }; });

if (mode === 'list') (KIND === 'dead' ? makeList : makeNotToolsList)();
else if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: list, preview, apply or undo.'); process.exit(1); }
else {
  const prisma = new PrismaClient();
  const FIELDS = { id: true, name: true, slug: true, deletedAt: true, ownerId: true, listingTier: true, reviewNote: true };
  const recount = async (db) => {
    await db.$executeRaw`UPDATE "ToolCategory" tc SET "toolCount" = (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = tc.id AND t."deletedAt" IS NULL) WHERE tc.level = 1`;
    await db.$executeRaw`UPDATE "ToolCategory" p SET "toolCount" = (SELECT COALESCE(SUM(c."toolCount"), 0)::int FROM "ToolCategory" c WHERE c."parentId" = p.id)
      + (SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = p.id AND t."deletedAt" IS NULL) WHERE p.level = 0`;
  };
  let done = 0, skipped = 0;
  try {
    if (mode === 'undo') {
      const hidden = await prisma.aiTool.findMany({ where: { deletedAt: { not: null }, reviewNote: { startsWith: MARK } }, select: FIELDS });
      for (const t of hidden) {
        // The note the tool had before is kept after " | was: " and put back.
        const was = t.reviewNote.includes(' | was: ') ? t.reviewNote.split(' | was: ').slice(1).join(' | was: ') : null;
        await prisma.aiTool.update({ where: { id: t.id }, data: { deletedAt: null, reviewNote: was } });
        console.log(`  restored  ${t.name}  (/tools/${t.slug})`);
        done++;
      }
      if (done) await recount(prisma);
      console.log(done ? `\n${done} tools restored.` : 'Nothing to undo: no tool was hidden by this script.');
    } else {
      if (!existsSync(LIST)) { console.error('No list yet. Make it first.'); process.exit(1); }
      const ready = [];
      for (const item of readList()) {
        const t = await prisma.aiTool.findUnique({ where: { slug: item.slug }, select: FIELDS });
        let why = '';
        if (!t) why = 'not found';
        else if (t.deletedAt) why = t.reviewNote?.startsWith(MARK) ? 'already hidden by this script' : 'already deleted';
        else if (t.ownerId) why = 'a founder owns it: decide this one by hand';
        else if (t.listingTier !== 'FREE') why = `paid tier (${t.listingTier}): decide this one by hand`;
        if (why) { console.log(`  SKIPPED  ${item.name} (${item.slug}): ${why}`); skipped++; continue; }
        console.log(`  ${mode === 'apply' ? 'hidden' : 'would hide'}  ${t.name}  (/tools/${t.slug})  ${item.why}`);
        ready.push({ t, item });
      }
      done = ready.length;
      if (mode === 'apply' && ready.length) {
        const day = new Date().toISOString().slice(0, 10);
        await prisma.$transaction(async (tx) => {
          for (const { t, item } of ready) {
            const note = `${MARK}${item.why}, ${KIND === 'dead' ? 'checked' : 'reviewed'} ${day}${t.reviewNote ? ` | was: ${t.reviewNote}` : ''}`;
            await tx.aiTool.update({ where: { id: t.id }, data: { deletedAt: new Date(), reviewNote: note } });
          }
          await recount(tx);
        }, { timeout: 120_000, maxWait: 20_000 });
      }
      console.log(mode === 'apply'
        ? `\n${done} tools hidden, ${skipped} skipped. To put them back: ${UNDO_HINT}`
        : `\n${done} tools would be hidden, ${skipped} skipped. Nothing was changed.`);
    }
  } finally { await prisma.$disconnect(); }
}
