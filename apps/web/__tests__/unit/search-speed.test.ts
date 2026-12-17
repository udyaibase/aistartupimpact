import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

vi.mock('@/lib/db', () => ({ sql: Object.assign(() => ({}), { unsafe: () => ({}) }) }));

import { jobWordQuery } from '@/lib/jobs/search';

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('job search uses the search index', () => {
  it('turns what was typed into words that must all match, from their first letters', () => {
    expect(jobWordQuery('ML Engineer')).toBe('ml:* & engineer:*');
    expect(jobWordQuery('  engin ')).toBe('engin:*');
    expect(jobWordQuery('node.js / react')).toBe('node:* & js:* & react:*');
    expect(jobWordQuery('डेटा engineer')).toBe('डेटा:* & engineer:*');
  });

  it('nothing typed can change the meaning of the query', () => {
    expect(jobWordQuery("a' | b & !c:* <-> (d)")).toBe('a:* & b:* & c:* & d:*');
    expect(jobWordQuery('++ -- !!')).toBeNull();
    expect(jobWordQuery('')).toBeNull();
    expect(jobWordQuery(Array.from({ length: 30 }, (_, i) => `w${i}`).join(' '))!.split(' & ')).toHaveLength(8);
  });

  it('the search no longer reads the text of every open job', () => {
    const lib = src('lib/jobs/search.ts');
    expect(lib).toContain(`jl."searchVector" @@ to_tsquery('english', \${wordQuery})`);
    expect(lib).not.toMatch(/jl\.title ILIKE \$\{searchQuery\}/);
    expect(lib).not.toMatch(/unnest\(jl\.skills\)/);
    // The company is found through its own index, not by joining it into an OR.
    expect(lib).toContain(`jl."employerId" IN (SELECT c.id FROM "JobBoardEmployer" c WHERE c."companyName" ILIKE \${searchQuery})`);
  });

  it('the database has what the queries need: skills in the job search data and "contains" indexes', () => {
    const sql = src('../../packages/database/prisma/migrations/20261226090000_search_speed/migration.sql');
    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    expect(sql).toContain(`array_to_string(NEW.skills, ' ')`);
    for (const idx of ['Startup_name_trgm_idx', 'AiTool_name_trgm_idx', 'JobBoardListing_title_trgm_idx', 'JobBoardEmployer_companyName_trgm_idx', 'Event_title_trgm_idx']) expect(sql).toContain(idx);
  });
});

describe('a view does not rebuild search data', () => {
  const sql = src('../../packages/database/prisma/migrations/20261226090000_search_speed/migration.sql');

  it('search data is rebuilt only when the words change', () => {
    expect(sql).toContain('BEFORE INSERT OR UPDATE OF title, "shortDescription", description, skills ON "JobBoardListing"');
    expect(sql).toContain('BEFORE INSERT OR UPDATE OF title, excerpt, "contentText", "seoDescription" ON "Article"');
    expect(sql).toContain('BEFORE INSERT OR UPDATE OF name, tagline, description ON "Startup"');
    expect(sql).toContain('DROP TRIGGER IF EXISTS tool_search_vector_trigger ON "AiTool"');
  });

  it('a view is counted in one statement, so two first views at once both count', () => {
    const route = src('app/api/track/route.ts');
    expect(route).toContain('ON CONFLICT ("entityType", "entityId", date) DO UPDATE SET');
    expect(route).not.toContain('const existing = await sql');
  });
});

describe('the For-you list is kept for a few minutes', () => {
  it('is cached per person and cleared when they save their choices', () => {
    expect(src('app/api/user/recommendations/route.ts')).toContain('cached(recommendationsKey(userId), { ttl: 300 }, () => recommendFor(userId))');
    expect(src('lib/profile/preferences-actions.ts').match(/invalidateCache\(recommendationsKey\(session\.id\)\)/g)).toHaveLength(2);
    expect(src('app/onboarding/actions.ts')).toContain('invalidateCache(recommendationsKey(userId))');
  });
});

describe('repeated searches and far pages', () => {
  it('the same search gives the same cache key whatever order its filters came in, and never a long one', async () => {
    const { searchKey } = await import('@/lib/cache');
    expect(searchKey('jobs:search', { q: 'ml', city: 'Pune' })).toBe(searchKey('jobs:search', { city: 'Pune', q: 'ml', category: null, sort: '' }));
    expect(searchKey('jobs:search', { q: 'ml' })).not.toBe(searchKey('jobs:search', { q: 'ai' }));
    expect(searchKey('jobs:search', { q: 'ml' })).not.toBe(searchKey('startups:search', { q: 'ml' }));
    const long = searchKey('jobs:search', { q: 'x'.repeat(5000) });
    expect(long.length).toBeLessThan(120);
    expect(long).not.toBe(searchKey('jobs:search', { q: 'x'.repeat(4999) + 'y' }));
  });

  it('the startup list stops at a last page, like the other lists', async () => {
    vi.resetModules();
    const { parseDirectoryQuery, MAX_PAGE } = await import('@/lib/startups/directory');
    expect(parseDirectoryQuery((k) => (k === 'page' ? '999999' : null)).page).toBe(MAX_PAGE);
    expect(parseDirectoryQuery((k) => (k === 'page' ? '3' : null)).page).toBe(3);
  });

  it('search routes answer repeated searches from the cache', () => {
    expect(src('app/api/jobs/search/route.ts')).toContain("cached(searchKey('jobs:search', { filters, page }), { ttl: 30, staleTtl: 60 }");
    expect(src('app/api/startups/search/route.ts')).toContain("cached(searchKey('startups:search', query), { ttl: 60, staleTtl: 120 }");
  });

  it('the For-you list picks jobs for the chosen roles before the newest ones', () => {
    expect(src('lib/personalization/recommend.ts')).toContain('ORDER BY (jl.category::text = ANY(${job.roles}::text[])) DESC, jl."createdAt" DESC LIMIT 100');
  });
});

describe('startup search reads only startups that can match', () => {
  const dir = src('lib/startups/directory.ts');
  const sql = src('../../packages/database/prisma/migrations/20261228090000_startup_search_index/migration.sql');

  it('picks candidates through the indexes first, then applies the exact rule to those', () => {
    expect(dir).toContain('where: sql`(${candidates} AND ${exact})`,');
    // Every way the exact rule can accept a startup is also in the first pick.
    expect(dir).toContain(`sql\`s."searchVector" @@ to_tsquery('english', \${allTerms})\``);
    expect(dir).toContain('sql`${g[0]} <% lower(s.name)`');
    expect(dir).toContain("sql`s.category ILIKE ${escapeLike(c) + '%'}`");
  });

  it('checks the database limit inside the query itself, so old and new connections both give the right answer', () => {
    expect(dir).toContain("COALESCE(current_setting('pg_trgm.word_similarity_threshold', true)::float8, 1) <= ${NAME_SIMILARITY_LIMIT}");
    // With the limit: the index pick. Without it: every approved startup goes on to the exact rule, as before.
    expect(dir).toContain('WHERE ${limitInPlace} AND s."deletedAt" IS NULL AND s."isApproved" = true AND (${roughPick})');
    expect(dir).toContain('WHERE NOT (${limitInPlace}) AND s."deletedAt" IS NULL AND s."isApproved" = true');
    expect(dir).toContain('export const NAME_SIMILARITY_LIMIT = 0.45;');
    expect(sql).toContain('SET pg_trgm.word_similarity_threshold = 0.45');
    expect(sql).toContain('USING GIN (lower(name) gin_trgm_ops)');
    expect(sql).toContain('USING GIN (category gin_trgm_ops)');
  });

  it('the tools list has a ceiling, and impact scores have their own daily job', () => {
    expect(src('lib/db.ts').match(/LIMIT \$\{DIRECTORY_TOOLS_MAX\}/g)).toHaveLength(2);
    expect(src('app/api/admin/impact-scores/route.ts')).toContain("trackCronRoute('impact-scores'");
    expect(src('app/api/admin/data-retention/route.ts')).not.toContain('refreshImpactScores(');
    expect(src('../../packages/database/ops.ts')).toContain("'impact-scores'");
  });
});

describe('sitemaps for sections that outgrow one file', () => {
  it('a section gets further parts only when it has more pages than one file holds', async () => {
    const { partsFor, SITEMAP_PART_SIZE } = await import('@/lib/seo/sitemap-parts');
    expect(SITEMAP_PART_SIZE).toBeLessThan(50_000);
    expect(partsFor(0)).toEqual([]);
    expect(partsFor(SITEMAP_PART_SIZE)).toEqual([]);
    expect(partsFor(SITEMAP_PART_SIZE + 1)).toEqual([2]);
    expect(partsFor(100_000)).toEqual([2, 3]);
  });

  it('writes valid XML and escapes what is in an address', async () => {
    const { sitemapXml } = await import('@/lib/seo/sitemap-parts');
    const out = sitemapXml('https://udyaibase.com/', 'startups', [{ slug: 'a&b <c>', lastModified: new Date('2026-12-15T00:00:00Z') }, { slug: 'plain', lastModified: new Date('nope') }]);
    expect(out).toContain('<loc>https://udyaibase.com/startups/a%26b%20%3Cc%3E</loc><lastmod>2026-12-15T00:00:00.000Z</lastmod>');
    expect(out).toContain('<url><loc>https://udyaibase.com/startups/plain</loc></url>');
    expect(out).not.toContain('Invalid');
  });

  it('the first file and the further parts use the same order and size, and robots.txt lists the parts', () => {
    for (const f of ['app/(public)/startups/sitemap.ts', 'app/(public)/jobs/sitemap.ts', 'app/(public)/tools/sitemap.ts']) expect(src(f)).toContain('LIMIT ${SITEMAP_PART_SIZE}');
    expect(src('app/robots.ts')).toContain('`${domain}/sitemap-more/${s}/${part}`');
    const route = src('app/sitemap-more/[section]/[page]/route.ts');
    expect(route).toContain('part < 2 || part > 200');
  });
});

describe('the daily clean-up runs as separate steps', () => {
  const route = src('app/api/admin/data-retention/route.ts');

  it('one failing step does not stop the others, and the failure is reported so monitoring alerts', () => {
    expect(route).toContain("failedSteps.push(name);");
    expect(route).toContain('{ success: false, error: `Clean-up steps failed: ${failedSteps.join(\', \')}`, results, failedSteps, skippedSteps, executedAt: now.toISOString() },');
    expect(route).toContain('{ status: 500 },');
    expect((route.match(/await step\('/g) ?? []).length).toBeGreaterThanOrEqual(20);
  });

  it('near the time limit the steps not started are left for the next day', () => {
    expect(route).toContain('const overTime = deadlineIn(270_000);');
    expect(route).toContain('if (overTime()) { skippedSteps.push(name); return; }');
    expect(route).toContain('export const maxDuration = 300;');
  });

  it('warns before the AI tools list reaches the size the browser search can hold', () => {
    expect(route).toContain('if (tools >= DIRECTORY_TOOLS_MAX * 0.8) {');
    expect(route).toContain("opsAlert('tools-directory-near-limit'");
  });
});

describe('funding data is counted in the database', () => {
  it('the live count and the checkout no longer load every startup and round', () => {
    const preview = src('app/api/funding-data/preview/route.ts');
    const checkout = src('app/api/funding-data/checkout/route.ts');
    expect(preview).toContain('await summarizeSelection(filters, 5)');
    expect(checkout).toContain('await summarizeSelection(filters, 0)');
    for (const r of [preview, checkout]) expect(r).not.toContain('loadDataset');
    // The paid file itself is still built by the one function that applies the rules.
    expect(src('app/api/funding-data/download/route.ts')).toContain('selectStartups(await loadDataset(), filters, p.startupLimit');
  });

  it('applies the same rules as the file: a round in the period when one is chosen or "funded only" is on', () => {
    const lib = src('lib/funding/dataset.ts');
    expect(lib).toContain('const needsRound = !!(start || end) || f.fundedOnly;');
    expect(lib).toContain('ORDER BY r.last DESC NULLS LAST,');
    // A city nobody has gives no startups, not all of them.
    expect(lib).toContain('Prisma.sql`AND false`');
  });
});
