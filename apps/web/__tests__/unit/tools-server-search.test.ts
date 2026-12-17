import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const tool = (i: number, over: Record<string, unknown> = {}) => ({
  id: `t${i}`, slug: `tool-${i}`, name: `Tool ${String(i).padStart(4, '0')}`, tagline: i % 7 === 0 ? 'Write blog posts faster' : 'Does a job', logoUrl: null,
  category: i % 2 ? 'Copywriting' : 'Editors', categorySlug: i % 2 ? 'copywriting' : 'editors', parentCategory: i % 4 < 2 ? 'Writing' : 'Coding', parentCategorySlug: i % 4 < 2 ? 'writing' : 'coding',
  rating: (i % 50) / 10, pricing: ['FREE', 'FREEMIUM', 'PAID'][i % 3], verdict: null, hasApi: i % 5 === 0, hasMobileApp: false,
  freeTrialDays: i % 6 === 0 ? 14 : null, upvoteCount: i % 97, saveCount: 0, launchYear: 2015 + (i % 10), country: 'IN', city: null, founderNames: [], ...over,
});
const data = vi.hoisted(() => ({ tools: [] as any[], tagMap: {} as Record<string, string[]>, groups: [] as any[] }));
vi.mock('@/lib/db', () => ({
  getDirectoryToolsDirect: async () => data.tools,
  getToolTagMappingsDirect: async () => data.tagMap,
  getToolTagGroupsForFilterDirect: async () => data.groups,
}));

import { filterAndSortTools, tagGroupIndex } from '@/lib/tools/filter';
import { indexTools, searchTools } from '@/lib/search/tool-search';
import { parseToolSearch, searchToolsDirectory, TOOLS_PAGE_MAX } from '@/lib/tools/server-search';

data.tools = Array.from({ length: 12_000 }, (_, i) => tool(i));
data.groups = [{ id: 'g1', tags: [{ id: 'a', name: 'Chrome extension' }, { id: 'b', name: 'Mobile app' }] }, { id: 'g2', tags: [{ id: 'c', name: 'Open source' }] }];
for (let i = 0; i < 12_000; i++) data.tagMap[`t${i}`] = [i % 3 === 0 ? 'a' : 'b', ...(i % 10 === 0 ? ['c'] : [])];

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const params = (q: Record<string, string>) => parseToolSearch((k) => q[k] ?? null);
const NONE = { category: 'all', subcategory: 'all', pricing: 'all', tagIds: [] as string[], freeTrialOnly: false, sort: 'rating' as const };

describe('AI tools search on the server', () => {
  it('sends one page, however many tools there are', async () => {
    const r = await searchToolsDirectory(params({ pageSize: '30' }));
    expect(r.total).toBe(12_000);
    expect(r.tools).toHaveLength(30);
    expect(r.pageCount).toBe(400);
    expect(JSON.stringify(r).length).toBeLessThan(30_000);
    // Only the tags of the tools on the page.
    expect(Object.keys(r.toolTagMap)).toHaveLength(30);
  });

  it('gives the same tools in the same order as the search that used to run in the browser', async () => {
    const tagName = new Map(data.groups.flatMap((g: any) => g.tags.map((t: any) => [t.id, t.name] as const)));
    const index = indexTools(data.tools, (t: any) => (data.tagMap[t.id] || []).map((id: string) => String(tagName.get(id) || '')));
    const groupOfTag = tagGroupIndex(data.groups);
    const inBrowser = filterAndSortTools(searchTools(index, 'write blog posts').tools, { ...NONE, pricing: 'FREE', sort: 'relevance' }, data.tagMap, groupOfTag);
    const r = await searchToolsDirectory(params({ q: 'write blog posts', pricing: 'FREE', pageSize: '60' }));
    expect(r.total).toBe(inBrowser.length);
    expect(r.total).toBeGreaterThan(0);
    expect(r.tools.map((t) => t.id)).toEqual(inBrowser.slice(0, 60).map((t: any) => t.id));
    const page3 = await searchToolsDirectory(params({ q: 'write blog posts', pricing: 'FREE', pageSize: '60', page: '3' }));
    expect(page3.tools.map((t) => t.id)).toEqual(inBrowser.slice(120, 180).map((t: any) => t.id));
  });

  it('filters the same way: category, subcategory, price, free trial, and tags (any in a group, every group)', async () => {
    const groupOfTag = tagGroupIndex(data.groups);
    const f = { category: 'writing', subcategory: 'editors', pricing: 'PAID', tagIds: ['a', 'b', 'c', 'unknown'], freeTrialOnly: false, sort: 'name' as const };
    const local = filterAndSortTools(data.tools, f, data.tagMap, groupOfTag);
    const r = await searchToolsDirectory(params({ category: 'writing', sub: 'editors', pricing: 'PAID', tags: 'a,b,c,unknown', sort: 'name', pageSize: '60' }));
    expect(r.total).toBe(local.length);
    expect(local.length).toBeGreaterThan(0);
    // Group 1 is satisfied by a or b (every tool has one); group 2 needs c, which one tool in ten has.
    expect(local.every((t: any) => data.tagMap[t.id].includes('c') && t.parentCategorySlug === 'writing' && t.categorySlug === 'editors' && t.pricing === 'PAID')).toBe(true);
    expect(r.tools.map((t) => t.name)).toEqual(local.slice(0, 60).map((t: any) => t.name));
    const trial = await searchToolsDirectory(params({ trial: '1', pageSize: '5' }));
    expect(trial.tools.every((t) => (t.freeTrialDays ?? 0) > 0)).toBe(true);
  });

  it('sorts as the list does, and "best match" falls back to top rated without a search', async () => {
    const top = await searchToolsDirectory(params({ sort: 'relevance', pageSize: '5' }));
    expect(top.tools.map((t) => t.rating)).toEqual([4.9, 4.9, 4.9, 4.9, 4.9]);
    const up = await searchToolsDirectory(params({ sort: 'upvotes', pageSize: '3' }));
    expect(up.tools.every((t) => t.upvoteCount === 96)).toBe(true);
  });

  it('a page past the end gives the last page, and odd input is made safe', async () => {
    const r = await searchToolsDirectory(params({ pricing: 'FREE', page: '99999', pageSize: '50' }));
    expect(r.page).toBe(r.pageCount);
    expect(r.tools.length).toBeGreaterThan(0);
    const p = params({ pageSize: '100000', page: '-4', sort: 'drop table', q: 'x'.repeat(500), tags: Array.from({ length: 200 }, (_, i) => `t${i}`).join(',') });
    expect(p.pageSize).toBe(TOOLS_PAGE_MAX);
    expect(p.page).toBe(1);
    expect(p.sort).toBe('');
    expect(p.q).toHaveLength(120);
    expect(p.tagIds).toHaveLength(40);
  });

  it('the search box on the tools home can narrow to a parent category or a subcategory', async () => {
    const parent = await searchToolsDirectory(params({ anycat: 'coding', pageSize: '60' }));
    expect(parent.tools.every((t) => t.parentCategorySlug === 'coding')).toBe(true);
    const sub = await searchToolsDirectory(params({ anycat: 'editors', pageSize: '60' }));
    expect(sub.tools.every((t) => t.categorySlug === 'editors')).toBe(true);
  });
});

describe('the tools pages no longer download the whole directory', () => {
  it('the full list asks the server for a page, and the home search asks for a few matches', () => {
    expect(src('app/(public)/tools/all/AllTools.tsx')).toContain('searchUrl="/api/tools/search"');
    expect(src('app/(public)/tools/all/AllTools.tsx')).not.toContain('fullDataUrl');
    const hero = src('components/tools/ToolsHeroSearch.tsx');
    expect(hero).toContain('fetch(`/api/tools/search?${searchKey}`)');
    expect(hero).not.toContain('/api/tools/directory');
    expect(hero).not.toContain('indexTools(');
  });

  it('the list and the server use one set of filter rules', () => {
    const list = src('components/ToolsListWithComparison.tsx');
    expect(list).toContain("import { filterAndSortTools, tagGroupIndex } from '@/lib/tools/filter';");
    expect(src('lib/tools/server-search.ts')).toContain("import { filterAndSortTools, tagGroupIndex, TOOL_SORTS, type ToolSort } from '@/lib/tools/filter';");
    // An answer for an older search is dropped, and typing waits a moment before asking.
    expect(list).toContain('return () => { stale = true; clearTimeout(timer); };');
  });

  it('the route is rate limited and does not store what was searched', () => {
    const route = src('app/api/tools/search/route.ts');
    expect(route).toContain('checkRateLimit(apiRateLimit, `tools-search:${getClientIdentifier(request)}`)');
    expect(route).not.toMatch(/INSERT|SearchQuery|prisma/);
  });
});
