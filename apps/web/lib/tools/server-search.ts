import { getDirectoryToolsDirect, getToolTagGroupsForFilterDirect, getToolTagMappingsDirect } from '@/lib/db';
import { indexTools, searchTools, type ToolIndex } from '@/lib/search/tool-search';
import { filterAndSortTools, tagGroupIndex, TOOL_SORTS, type ToolSort } from '@/lib/tools/filter';

/**
 * Search and filters for the AI tools list, on the server.
 *
 * The browser used to download the whole directory and search it there, which grows with every tool added. Now it
 * asks for one page: the same search (lib/search/tool-search.ts) and the same filter rules (lib/tools/filter.ts)
 * run here, over the directory this server already keeps (read from the cache, with the search index built once a
 * minute), and only the tools of that page are sent.
 */

export const TOOLS_PAGE_MAX = 60;

export interface ToolSearchParams {
  q: string;
  category: string;
  subcategory: string;
  /** Matches a parent category or a subcategory (the search box on the tools home offers both in one list). */
  anyCategory: string;
  pricing: string;
  tagIds: string[];
  freeTrialOnly: boolean;
  /** Empty: best match while searching, top rated otherwise. */
  sort: ToolSort | '';
  page: number;
  pageSize: number;
}

export function parseToolSearch(get: (key: string) => string | null): ToolSearchParams {
  const text = (k: string, max = 80) => (get(k) ?? '').trim().slice(0, max);
  const int = (k: string, fallback: number) => { const n = Number.parseInt(get(k) ?? '', 10); return Number.isFinite(n) ? n : fallback; };
  const sort = text('sort');
  return {
    q: text('q', 120),
    category: text('category') || 'all',
    subcategory: text('sub') || 'all',
    anyCategory: text('anycat'),
    pricing: text('pricing') || 'all',
    tagIds: text('tags', 2000).split(',').map((t) => t.trim()).filter(Boolean).slice(0, 40),
    freeTrialOnly: get('trial') === '1',
    sort: (TOOL_SORTS as string[]).includes(sort) ? (sort as ToolSort) : '',
    page: Math.min(2000, Math.max(1, int('page', 1))),
    pageSize: Math.min(TOOLS_PAGE_MAX, Math.max(1, int('pageSize', 30))),
  };
}

type DirectoryTool = Awaited<ReturnType<typeof getDirectoryToolsDirect>>[number];
type TagGroups = { id: string; tags: { id: string; name: string }[] }[];

let built: { at: number; tools: DirectoryTool[]; index: ToolIndex<DirectoryTool>; tagMap: Record<string, string[]>; groupOfTag: Map<string, string> } | null = null;
const INDEX_FOR_MS = 60_000;

/** The directory with its search index, kept by this server for a minute. */
async function directory() {
  if (built && Date.now() - built.at < INDEX_FOR_MS) return built;
  const [tools, tagMap, tagGroups] = await Promise.all([getDirectoryToolsDirect(), getToolTagMappingsDirect(), getToolTagGroupsForFilterDirect()]);
  const groups = tagGroups as unknown as TagGroups;
  const tagName = new Map<string, string>();
  for (const g of groups) for (const t of g.tags) tagName.set(t.id, t.name);
  const index = indexTools(tools, (tool) => (tagMap[tool.id] || []).map((id) => tagName.get(id) || '').filter(Boolean));
  // An empty list is usually a failed read: use it for this answer but don't keep it for a minute.
  const next = { at: Date.now(), tools, index, tagMap, groupOfTag: tagGroupIndex(groups) };
  if (tools.length) built = next;
  return next;
}

/** The fields the list and its cards read (the same ones the browser used to get for every tool). */
const card = (t: DirectoryTool) => ({
  id: t.id, slug: t.slug, name: t.name, tagline: t.tagline, logoUrl: t.logoUrl,
  category: t.category, categorySlug: t.categorySlug, parentCategory: t.parentCategory, parentCategorySlug: t.parentCategorySlug,
  rating: t.rating, pricing: t.pricing, verdict: t.verdict, hasApi: t.hasApi, hasMobileApp: t.hasMobileApp,
  freeTrialDays: t.freeTrialDays, upvoteCount: t.upvoteCount, launchYear: t.launchYear, country: t.country,
  founderNames: t.founderNames,
});

export async function searchToolsDirectory(p: ToolSearchParams) {
  const dir = await directory();
  const found = p.q ? searchTools(dir.index, p.q) : null;
  // "Best match" only means something while searching.
  const sort: ToolSort = p.sort && !(p.sort === 'relevance' && !found) ? p.sort : found ? 'relevance' : 'rating';
  let tools = filterAndSortTools(found ? found.tools : dir.tools, {
    category: p.category, subcategory: p.subcategory, pricing: p.pricing, tagIds: p.tagIds, freeTrialOnly: p.freeTrialOnly, sort,
  }, dir.tagMap, dir.groupOfTag);
  if (p.anyCategory) tools = tools.filter((t) => (t.parentCategorySlug || t.categorySlug) === p.anyCategory || t.categorySlug === p.anyCategory);

  const total = tools.length;
  const pageCount = Math.max(1, Math.ceil(total / p.pageSize));
  // A page past the end (an old link, or filters that left fewer tools) gives the last one.
  const page = Math.min(p.page, pageCount);
  const shown = tools.slice((page - 1) * p.pageSize, page * p.pageSize);
  const toolTagMap: Record<string, string[]> = {};
  for (const t of shown) if (dir.tagMap[t.id]?.length) toolTagMap[t.id] = dir.tagMap[t.id];
  return { tools: shown.map(card), total, page, pageCount, toolTagMap, relaxed: found?.relaxed ?? false };
}

/** Every filter tag, for the "show all" filters panel and old ?tag=<slug> links. */
export async function allToolTagGroups() {
  return getToolTagGroupsForFilterDirect();
}
