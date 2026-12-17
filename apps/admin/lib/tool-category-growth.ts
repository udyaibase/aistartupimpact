/**
 * Growing the AI tool category structure: merge two subcategories, split one, or promote one to a main category.
 *
 * Nothing here deletes a category. A merged one is switched off and its link redirects (the public category page
 * reads "previousSlugs"), so no visitor and no search engine lands on a dead page. Each change runs as one
 * transaction: all of it or none of it.
 *
 * The functions take the database handle, so they can be run against a database without a signed-in admin
 * (the admin actions in app/(dashboard)/tools-dir/categories/actions.ts add the sign-in check and the audit entry).
 */
import type { NeonQueryFunction } from '@neondatabase/serverless';

type Sql = NeonQueryFunction<false, false>;

export type GrowthResult =
  | { success: false; error: string }
  | { success: true; moved: number; resourceId: string; /** Category links whose public pages changed. */ links: string[]; details: Record<string, unknown> };

export const slugOf = (name: string) =>
  name.toLowerCase().replace(/&/g, ' ').replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

/** True when no category uses this link now and none used it before (an old link must keep redirecting). */
async function linkIsFree(sql: Sql, slug: string) {
  const rows = await sql`SELECT 1 FROM "ToolCategory" WHERE slug = ${slug} OR ${slug} = ANY("previousSlugs") LIMIT 1`;
  return rows.length === 0;
}

/** The two statements that bring the shown counts up to date, for use inside a transaction. */
const recount = (sql: Sql) => [
  sql`UPDATE "ToolCategory" c SET "toolCount" = (
        SELECT COUNT(*)::int FROM "AiTool" t WHERE t."categoryId" = c.id AND t."deletedAt" IS NULL AND t.status IN ('APPROVED', 'FEATURED')
      ) WHERE c.level = 1`,
  sql`UPDATE "ToolCategory" p SET "toolCount" = (
        SELECT COALESCE(SUM(c."toolCount"), 0)::int FROM "ToolCategory" c WHERE c."parentId" = p.id AND c."isActive" = true
      ) WHERE p.level = 0`,
];

/**
 * Merge: every tool and every reader interest of one subcategory moves to another, the first is switched off,
 * and its link (with any older links it had) redirects to the second.
 */
export async function mergeSubcategory(sql: Sql, fromId: string, intoId: string): Promise<GrowthResult> {
  if (!fromId || !intoId || fromId === intoId) return { success: false, error: 'Choose two different subcategories.' };
  const rows = await sql`SELECT id, name, slug, "previousSlugs", level, "isActive" FROM "ToolCategory" WHERE id IN (${fromId}, ${intoId})` as any[];
  const from = rows.find((r) => r.id === fromId);
  const into = rows.find((r) => r.id === intoId);
  if (!from || !into) return { success: false, error: 'Subcategory not found.' };
  if (from.level !== 1 || into.level !== 1) return { success: false, error: 'Only subcategories can be merged.' };
  if (!into.isActive) return { success: false, error: `"${into.name}" is switched off. Switch it on first, or choose another.` };

  const oldLinks = [...new Set([...(into.previousSlugs || []), from.slug, ...(from.previousSlugs || [])])].filter((s) => s !== into.slug);
  const [count] = await sql`SELECT COUNT(*)::int AS n FROM "AiTool" WHERE "categoryId" = ${fromId}` as any[];

  await sql.transaction([
    sql`UPDATE "AiTool" SET "categoryId" = ${intoId} WHERE "categoryId" = ${fromId}`,
    sql`INSERT INTO "WebUserInterest" ("userId", "categoryId") SELECT "userId", ${intoId} FROM "WebUserInterest" WHERE "categoryId" = ${fromId} ON CONFLICT DO NOTHING`,
    sql`DELETE FROM "WebUserInterest" WHERE "categoryId" = ${fromId}`,
    sql`UPDATE "ToolCategory" SET "isActive" = false, "previousSlugs" = ARRAY[]::text[] WHERE id = ${fromId}`,
    sql`UPDATE "ToolCategory" SET "previousSlugs" = ${oldLinks}::text[] WHERE id = ${intoId}`,
    ...recount(sql),
  ]);
  return { success: true, moved: count.n, resourceId: intoId, links: [from.slug, into.slug], details: { from: from.slug, into: into.slug, toolsMoved: count.n } };
}

/**
 * Split: a new subcategory is made next to an existing one, and the chosen tools move into it. The existing
 * one keeps its name, its link and the tools that were not chosen.
 */
export async function splitSubcategory(sql: Sql, sourceId: string, data: { name: string; description?: string; toolIds: string[] }): Promise<GrowthResult> {
  const name = (data.name || '').trim();
  const toolIds = [...new Set(data.toolIds || [])];
  if (!name) return { success: false, error: 'Give the new subcategory a name.' };
  if (toolIds.length === 0) return { success: false, error: 'Choose at least one tool to move.' };
  const [source] = await sql`SELECT id, slug, "parentId", level FROM "ToolCategory" WHERE id = ${sourceId} LIMIT 1` as any[];
  if (!source || source.level !== 1 || !source.parentId) return { success: false, error: 'Subcategory not found.' };
  const slug = slugOf(name);
  if (!slug) return { success: false, error: 'That name has no letters or numbers.' };
  if (!(await linkIsFree(sql, slug))) return { success: false, error: 'A category with this name, or an old link like it, already exists. Choose another name.' };
  const owned = await sql`SELECT id FROM "AiTool" WHERE id = ANY(${toolIds}::text[]) AND "categoryId" = ${sourceId}` as any[];
  if (owned.length !== toolIds.length) return { success: false, error: 'Some of the chosen tools are no longer in this subcategory. Reload and try again.' };

  const newId = crypto.randomUUID();
  await sql.transaction([
    sql`INSERT INTO "ToolCategory" (id, name, slug, description, icon, "parentId", level, "sortOrder", "isActive", "toolCount", "createdAt")
        VALUES (${newId}, ${name}, ${slug}, ${data.description?.trim() || null}, NULL, ${source.parentId}, 1,
                (SELECT COALESCE(MAX("sortOrder"), 0) + 10 FROM "ToolCategory" WHERE "parentId" = ${source.parentId}), true, 0, NOW())`,
    sql`UPDATE "AiTool" SET "categoryId" = ${newId} WHERE id = ANY(${toolIds}::text[]) AND "categoryId" = ${sourceId}`,
    ...recount(sql),
  ]);
  return { success: true, moved: toolIds.length, resourceId: newId, links: [source.slug, slug], details: { from: source.slug, newSlug: slug, toolsMoved: toolIds.length } };
}

/**
 * Promote: a subcategory that has grown becomes a main category. The new main category takes over the name
 * and the link, so the link keeps working and now shows the whole group. The tools stay in the old row, which
 * becomes the first subcategory of the new main category under the name given here (it can be split next).
 */
export async function promoteSubcategory(sql: Sql, subId: string, data: { firstSubName: string }): Promise<GrowthResult> {
  const [sub] = await sql`SELECT id, name, slug, description, level FROM "ToolCategory" WHERE id = ${subId} LIMIT 1` as any[];
  if (!sub || sub.level !== 1) return { success: false, error: 'Subcategory not found.' };
  const firstSubName = (data.firstSubName || '').trim();
  if (!firstSubName) return { success: false, error: 'Give the subcategory that keeps the tools a name.' };
  if (firstSubName.toLowerCase() === sub.name.toLowerCase()) return { success: false, error: 'It needs a different name from the new main category.' };
  const subSlug = slugOf(firstSubName);
  if (!subSlug || !(await linkIsFree(sql, subSlug))) return { success: false, error: 'A category with this name, or an old link like it, already exists. Choose another name.' };
  const sameName = await sql`SELECT 1 FROM "ToolCategory" WHERE level = 0 AND LOWER(name) = LOWER(${sub.name}) LIMIT 1`;
  if (sameName.length > 0) return { success: false, error: `A main category called "${sub.name}" already exists.` };

  const mainId = crypto.randomUUID();
  await sql.transaction([
    // The old row lets go of the link first, so the new main category can take it.
    sql`UPDATE "ToolCategory" SET slug = ${subSlug}, name = ${firstSubName} WHERE id = ${subId}`,
    sql`INSERT INTO "ToolCategory" (id, name, slug, description, icon, "parentId", level, "sortOrder", "isActive", "toolCount", "createdAt")
        VALUES (${mainId}, ${sub.name}, ${sub.slug}, ${sub.description}, NULL, NULL, 0,
                (SELECT COALESCE(MAX("sortOrder"), 0) + 10 FROM "ToolCategory" WHERE level = 0), true, 0, NOW())`,
    sql`UPDATE "ToolCategory" SET "parentId" = ${mainId}, "sortOrder" = 10 WHERE id = ${subId}`,
    ...recount(sql),
  ]);
  return { success: true, moved: 0, resourceId: mainId, links: [sub.slug, subSlug], details: { slug: sub.slug, firstSub: subSlug } };
}
