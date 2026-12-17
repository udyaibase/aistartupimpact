// Hides duplicate AI tool listings and points their old links at the listing that stays.
//
//   node tool-duplicates-remove.mjs preview   (default) shows what would happen. Changes nothing.
//   node tool-duplicates-remove.mjs apply     does it.
//   node tool-duplicates-remove.mjs undo      puts every listing this script hid back as it was.
//
// "Removing" a listing here means the same thing as the Delete button in admin: its deletedAt is set, so it leaves
// every list and search, and it can be brought back. Nothing is erased. The kept listing remembers the removed
// link (previousSlugs), which is what makes /tools/<old link> redirect to it. Upvotes, saves and reviews move to
// the kept listing, so no visitor loses what they did.
//
// Run it through scripts/tool-duplicates.sh, which asks for the connection string and for the word REMOVE.
import { PrismaClient } from '@prisma/client';

// Approved on 17 December 2026 from the duplicates report. [keep, remove], by link slug.
const PAIRS = [
  ['dzine-ai', 'dzine'],
  ['pixmaker-ai', 'pixmaker'],
  ['block-survey', 'blocksurvey'],
  ['freebeat-ai', 'freebeat'],
  ['hoppy-copy', 'hoppycopy'],
  ['intercom', 'intercom-fin'],
  ['journey-io', 'journey-lo'],
  ['kaiber', 'noisee-ai'],
  ['powtoon-ai', 'powtoon'],
  ['promethean-ai', 'prometheanai'],
  ['reclaim-ai', 'reclaim'],
  ['resume-trick', 'resumetrick'],
  ['salescloser', 'salescloser-ai'],
  ['snackz', 'autocut'],
  ['typeface', 'narrato'],
  ['vmake-labs', 'vmake'],
  ['wonsulting', 'networkai'],
];
// A different list can be passed for a trial run: TOOL_PAIRS="keep1:remove1,keep2:remove2".
const pairs = process.env.TOOL_PAIRS ? process.env.TOOL_PAIRS.split(',').map((p) => p.split(':').map((s) => s.trim())) : PAIRS;

const MARK = 'Duplicate listing, merged into /tools/';
const mode = process.argv[2] || 'preview';
if (!['preview', 'apply', 'undo'].includes(mode)) { console.error('Use: preview, apply or undo.'); process.exit(1); }

const prisma = new PrismaClient();
const domainOf = (url) => String(url || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[/?#].*$/, '');
const FIELDS = { id: true, name: true, slug: true, websiteUrl: true, status: true, deletedAt: true, ownerId: true, listingTier: true, previousSlugs: true, startupId: true, reviewNote: true };

/** Why a pair must not be touched, or '' when it is safe. Nothing is ever forced past one of these. */
function problem(keep, remove) {
  if (!keep) return 'the listing to keep was not found';
  if (!remove) return 'the listing to remove was not found';
  if (keep.id === remove.id) return 'both links are the same listing';
  if (keep.deletedAt) return 'the listing to keep is itself deleted';
  if (domainOf(keep.websiteUrl) !== domainOf(remove.websiteUrl)) return `the two websites differ (${domainOf(keep.websiteUrl)} / ${domainOf(remove.websiteUrl)})`;
  if (remove.ownerId) return 'a founder owns the listing to remove: decide this one by hand';
  if (remove.listingTier !== 'FREE') return `the listing to remove is on a paid tier (${remove.listingTier}): decide this one by hand`;
  return '';
}

let done = 0, skipped = 0;
try {
  if (mode === 'undo') {
    const hidden = await prisma.aiTool.findMany({ where: { deletedAt: { not: null }, reviewNote: { startsWith: MARK } }, select: FIELDS });
    if (!hidden.length) console.log('Nothing to undo: no listing was hidden by this script.');
    for (const t of hidden) {
      const keepSlug = t.reviewNote.slice(MARK.length);
      await prisma.$transaction(async (tx) => {
        const keep = await tx.aiTool.findUnique({ where: { slug: keepSlug }, select: FIELDS });
        if (keep) await tx.aiTool.update({ where: { id: keep.id }, data: { previousSlugs: keep.previousSlugs.filter((s) => s !== t.slug) } });
        await tx.aiTool.update({ where: { id: t.id }, data: { deletedAt: null, reviewNote: null } });
      });
      console.log(`  restored  ${t.name}  (/tools/${t.slug})`);
      done++;
    }
    console.log(`\n${done} listings restored. Upvotes, saves and reviews that were moved stay on the kept listing.`);
  } else {
    for (const [keepSlug, removeSlug] of pairs) {
      const [keep, remove] = await Promise.all([
        prisma.aiTool.findUnique({ where: { slug: keepSlug }, select: FIELDS }),
        prisma.aiTool.findUnique({ where: { slug: removeSlug }, select: FIELDS }),
      ]);
      if (remove?.deletedAt && remove.reviewNote === MARK + keepSlug) { console.log(`  already done  /tools/${removeSlug} -> /tools/${keepSlug}`); continue; }
      const why = problem(keep, remove) || (remove.deletedAt ? 'the listing to remove is already deleted' : '');
      if (why) { console.log(`  SKIPPED  ${keepSlug} / ${removeSlug}: ${why}`); skipped++; continue; }

      const [upvotes, saves, reviews] = await Promise.all([
        prisma.toolUpvote.count({ where: { toolId: remove.id } }),
        prisma.savedTool.count({ where: { toolSlug: remove.slug } }),
        prisma.toolReview.count({ where: { toolId: remove.id } }),
      ]);
      const moving = [upvotes && `${upvotes} upvotes`, saves && `${saves} saves`, reviews && `${reviews} reviews`].filter(Boolean).join(', ');
      console.log(`  ${mode === 'apply' ? 'removed' : 'would remove'}  ${remove.name}  (/tools/${remove.slug})  ->  keep  ${keep.name}  (/tools/${keep.slug})${moving ? `   moving ${moving}` : ''}`);
      done++;
      if (mode !== 'apply') continue;

      await prisma.$transaction(async (tx) => {
        // Move what visitors did. Where the same person did it on both listings, the kept listing's own row stays.
        const movedUpvotes = await tx.$executeRaw`UPDATE "ToolUpvote" u SET "toolId" = ${keep.id} WHERE u."toolId" = ${remove.id}
          AND NOT EXISTS (SELECT 1 FROM "ToolUpvote" k WHERE k."toolId" = ${keep.id} AND k."userId" = u."userId")`;
        await tx.$executeRaw`UPDATE "ToolReview" r SET "toolId" = ${keep.id} WHERE r."toolId" = ${remove.id}
          AND NOT EXISTS (SELECT 1 FROM "ToolReview" k WHERE k."toolId" = ${keep.id} AND k."userId" = r."userId")`;
        const movedSaves = await tx.$executeRaw`UPDATE "SavedTool" s SET "toolSlug" = ${keep.slug} WHERE s."toolSlug" = ${remove.slug}
          AND NOT EXISTS (SELECT 1 FROM "SavedTool" k WHERE k."toolSlug" = ${keep.slug} AND k."userId" = s."userId")`;
        // The numbers shown on the kept listing go up by exactly what moved to it. (They are not counted again from
        // scratch: a listing's shown number can be higher than its rows, and a recount would lower it.)
        await tx.$executeRaw`UPDATE "AiTool" SET "upvoteCount" = "upvoteCount" + ${movedUpvotes}, "saveCount" = "saveCount" + ${movedSaves}, "updatedAt" = NOW()
          WHERE id = ${keep.id}`;
        // The old link (and any older links the removed listing had) now leads to the kept listing.
        const links = [...new Set([...keep.previousSlugs, remove.slug, ...remove.previousSlugs])].filter((s) => s !== keep.slug);
        await tx.aiTool.update({ where: { id: keep.id }, data: { previousSlugs: links } });
        await tx.aiTool.update({ where: { id: remove.id }, data: { deletedAt: new Date(), reviewNote: MARK + keep.slug } });
      });
    }
    console.log(mode === 'apply'
      ? `\n${done} duplicate listings hidden, ${skipped} skipped. Old links now redirect. To put them back: ./scripts/tool-duplicates.sh undo`
      : `\n${done} would be hidden, ${skipped} skipped. Nothing was changed.`);
  }
} finally {
  await prisma.$disconnect();
}
