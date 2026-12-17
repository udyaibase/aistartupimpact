/**
 * The rules of the AI tools list: which tools pass the chosen filters, and in what order they are shown.
 * One place for both sides: the list component uses it for lists it holds whole (a category page), and the server
 * uses it for the full directory (lib/tools/server-search.ts), so both always give the same tools in the same order.
 * No imports: safe for server and browser.
 */

export type ToolSort = 'relevance' | 'rating' | 'upvotes' | 'name' | 'newest';
export const TOOL_SORTS: ToolSort[] = ['relevance', 'rating', 'upvotes', 'name', 'newest'];

export interface FilterableTool {
  id: string;
  name: string;
  categorySlug: string;
  parentCategorySlug?: string | null;
  pricing: string;
  rating: number;
  upvoteCount?: number | null;
  launchYear?: number | null;
  freeTrialDays?: number | null;
}

export interface ToolFilters {
  /** Parent category slug, or 'all'. */
  category: string;
  /** Subcategory slug, or 'all'. */
  subcategory: string;
  /** Pricing model, or 'all'. */
  pricing: string;
  tagIds: string[];
  freeTrialOnly: boolean;
  /** 'relevance' keeps the order the tools came in (the search ranking). */
  sort: ToolSort;
}

/** Which group each tag belongs to (the first group that lists it). */
export function tagGroupIndex(tagGroups: { id: string; tags: { id: string }[] }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const g of tagGroups) for (const t of g.tags) if (!m.has(t.id)) m.set(t.id, g.id);
  return m;
}

/**
 * `tools` is the whole list, or the search results best first. Returns a new array.
 * Tags: within a group any one is enough; across groups every group must match. A tag that is in no group is ignored.
 */
export function filterAndSortTools<T extends FilterableTool>(tools: T[], f: ToolFilters, toolTagMap: Record<string, string[]>, groupOfTag: Map<string, string>): T[] {
  const selectedByGroup = new Map<string, string[]>();
  for (const tagId of f.tagIds) {
    const group = groupOfTag.get(tagId);
    if (!group) continue;
    const list = selectedByGroup.get(group);
    if (list) list.push(tagId); else selectedByGroup.set(group, [tagId]);
  }

  const result = tools.filter((tool) => {
    const matchesCategory = f.category === 'all' || (tool.parentCategorySlug || tool.categorySlug) === f.category;
    const matchesSubcategory = f.subcategory === 'all' || tool.categorySlug === f.subcategory;
    const matchesPricing = f.pricing === 'all' || tool.pricing === f.pricing;
    const matchesTrial = !f.freeTrialOnly || (!!tool.freeTrialDays && tool.freeTrialDays > 0);
    if (!(matchesCategory && matchesSubcategory && matchesPricing && matchesTrial)) return false;
    if (selectedByGroup.size === 0) return true;
    const toolTags = new Set(toolTagMap[tool.id] || []);
    for (const [, groupTagIds] of selectedByGroup) if (!groupTagIds.some((id) => toolTags.has(id))) return false;
    return true;
  });

  switch (f.sort) {
    case 'rating': result.sort((a, b) => b.rating - a.rating); break;
    case 'upvotes': result.sort((a, b) => (b.upvoteCount || 0) - (a.upvoteCount || 0)); break;
    case 'name': result.sort((a, b) => a.name.localeCompare(b.name)); break;
    case 'newest': result.sort((a, b) => (b.launchYear || 0) - (a.launchYear || 0)); break;
  }
  return result;
}
