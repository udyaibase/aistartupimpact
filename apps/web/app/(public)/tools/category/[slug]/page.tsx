import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import CategoryToolsView from '@/components/tools/CategoryToolsView';
import { getDirectoryToolsDirect, getToolTagGroupsForFilterDirect, getToolTagMappingsDirect } from '@/lib/db';
import { sql } from '@/lib/db';

// Half an hour: a category that changes (a tool moved, a category merged) should not show the old page for a day.
export const revalidate = 1800;

// Pages are built on first visit and then cached (no list at build time); refreshed when content changes.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const params = await props.params;
  const categories = await sql`
    SELECT name, description FROM "ToolCategory" WHERE slug = ${params.slug} AND "isActive" = true LIMIT 1
  `;
  if (categories.length === 0) return { title: 'Category Not Found' };
  const cat = categories[0] as any;
  const title = `Best ${cat.name} AI Tools — Reviewed & Rated`;
  const description = cat.description || `Discover the best ${cat.name} AI tools. Compare features, pricing, and reviews.`;
  return {
    title,
    description,
    alternates: { canonical: `https://udyaibase.com/tools/category/${params.slug}` },
    openGraph: { title, description, type: 'website' },
  };
}

export default async function CategoryPage(props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  // Get category info
  const categories = await sql`
    SELECT id, name, slug, description, level, "parentId"
    FROM "ToolCategory"
    WHERE slug = ${params.slug} AND "isActive" = true
    LIMIT 1
  `;

  if (categories.length === 0) {
    // An old link: the category was merged into another one, or its link was corrected. Send the visitor (and
    // search engines, with a permanent redirect) to the category that replaced it.
    let movedTo: string | null = null;
    try {
      const rows = await sql`
        SELECT slug FROM "ToolCategory" WHERE ${params.slug} = ANY("previousSlugs") AND "isActive" = true LIMIT 1
      `;
      movedTo = (rows[0] as any)?.slug ?? null;
    } catch (e) {
      console.error('category redirect lookup failed:', e);
    }
    if (movedTo && movedTo !== params.slug) permanentRedirect(`/tools/category/${movedTo}`);
    notFound();
  }
  const category = categories[0] as any;

  // Parent and subcategory pages both show the parent's tools; a subcategory page starts filtered to itself.
  let parent = category;
  if (category.level !== 0 && category.parentId) {
    const rows = await sql`
      SELECT id, name, slug, description FROM "ToolCategory" WHERE id = ${category.parentId} AND "isActive" = true LIMIT 1
    `;
    if (rows.length > 0) parent = rows[0];
  }
  const isSubPage = parent.id !== category.id;

  const [subcategories, tools, tagGroups, allTagMap] = await Promise.all([
    sql`
      SELECT name, slug, description FROM "ToolCategory"
      WHERE "parentId" = ${parent.id} AND "isActive" = true
      ORDER BY "sortOrder" ASC, name ASC
    `,
    getDirectoryToolsDirect(parent.slug),
    getToolTagGroupsForFilterDirect(),
    getToolTagMappingsDirect(),
  ]);

  // A category with no listed tool is hidden: the structure holds a place for every kind of tool, and a place
  // shows only once a tool is filed there. So an empty category has no page, and an empty subcategory no tab.
  const usedSubcategories = new Set((tools as any[]).map((t) => t.categorySlug));
  const hasTools = isSubPage ? usedSubcategories.has(category.slug) : (tools as any[]).length > 0;
  if (!hasTools) notFound();
  const shownSubcategories = (subcategories as any[]).filter((c) => usedSubcategories.has(c.slug));

  // Only send this category's tag mappings to the browser.
  const toolTagMap: Record<string, string[]> = {};
  for (const t of tools as any[]) if (allTagMap[t.id]) toolTagMap[t.id] = allTagMap[t.id];
  // And only the tags those tools use: the filters never show a tag no tool here has.
  const usedTags = new Set(Object.values(toolTagMap).flat());
  const categoryTagGroups = (tagGroups as any[])
    .map((g) => ({ ...g, tags: g.tags.filter((t: any) => usedTags.has(t.id)) }))
    .filter((g) => g.tags.length > 0);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-24 sm:pb-10">
      <CategoryToolsView
        parent={{ name: parent.name, slug: parent.slug, description: parent.description }}
        subcategories={shownSubcategories.map((c) => ({ name: c.name, slug: c.slug, description: c.description }))}
        initialSubcategory={isSubPage ? category.slug : null}
        tools={tools as any[]}
        tagGroups={categoryTagGroups}
        toolTagMap={toolTagMap}
      />
    </div>
  );
}
