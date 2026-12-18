import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { startupCategoryFor } from '@/lib/search/understand';
import { parseDirectoryQuery } from '@/lib/startups/directory';
import { STARTUP_CATEGORIES, detectCategory } from '@/lib/categories';
import { AI_ROLES, currentSectorName } from '@udyaibase/utils/startup-sectors';
import { topicForStartupCategory } from '@udyaibase/utils/personalization';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const plan = JSON.parse(read('../../packages/database/startup-sectors.json'));

describe('startup sectors: the standard structure', () => {
  it('has 26 sectors, each with sub-sectors, and no link used twice', () => {
    expect(plan.sectors).toHaveLength(26);
    const links = plan.sectors.flatMap((s: any) => [s.slug, ...s.subs.map((x: any) => x.slug)]);
    expect(new Set(links).size).toBe(links.length);
    for (const s of plan.sectors) expect(s.subs.length).toBeGreaterThanOrEqual(4);
    expect(links.every((l: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(l))).toBe(true);
  });

  it('has the eight AI roles', () => {
    expect(plan.roles.map((r: any) => r.slug)).toEqual(['foundation-models', 'ai-infrastructure-and-compute', 'ai-developer-tools',
      'ai-application-for-a-business-function', 'ai-application-for-one-industry', 'consumer-ai-product', 'robotics-and-ai-hardware', 'ai-services-and-consulting']);
  });

  it('gives every old category value a sector to start in, or says it must be read', () => {
    const mains = new Set(plan.sectors.map((s: any) => s.name));
    for (const [old, to] of Object.entries(plan.oldToMain)) expect(to === null || mains.has(to as string), old).toBe(true);
  });

  it('adds only: a new table and two empty columns, with "category" left as it is', () => {
    const sql = read('../../packages/database/prisma/migrations/20270103090000_startup_sectors/migration.sql');
    expect(sql).toContain('CREATE TABLE IF NOT EXISTS "StartupSector"');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "sectorId" TEXT');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "aiRole" VARCHAR(60)');
    // ("ON DELETE" and "ON UPDATE" in a foreign key are rules for later, not changes to data.)
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM|UPDATE "Startup" SET|TRUNCATE/);
  });
});

describe('startup search understands old and new sector names', () => {
  it('keeps the old name and adds the new sector for a search word', () => {
    expect(startupCategoryFor('fintech')).toEqual(['FinTech', 'Financial Services']);
    expect(startupCategoryFor('healthcare')).toEqual(['HealthTech', 'Healthcare']);
    expect(startupCategoryFor('cybersecurity')).toEqual(['Cybersecurity', 'Security']);
    expect(startupCategoryFor('climate')).toEqual(['Climate', 'CleanTech', 'Energy & Climate']);
  });

  it('leaves a word alone whose sector kept its first letters', () => {
    expect(startupCategoryFor('robotics')).toEqual(['Robotics']);
    expect(startupCategoryFor('saas')).toEqual(['Enterprise Software']);
    expect(startupCategoryFor('mlops')).toEqual(['AI Infrastructure']);
  });

  it('every new sector named in the search list really is the start of a sector name', () => {
    const src = read('lib/search/understand.ts');
    const block = src.slice(src.indexOf('const NEW_SECTOR_FOR'), src.indexOf('for (const alias of'));
    const names = [...block.matchAll(/\['([^']+)'\]/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(10);
    for (const n of names) expect(plan.sectors.some((s: any) => s.name.startsWith(n)), n).toBe(true);
  });
});

describe('one list of names everywhere', () => {
  it('the AI roles in the code are the approved ones, in the same order', () => {
    expect(AI_ROLES.map((r) => ({ name: r.name, slug: r.slug, about: r.about }))).toEqual(plan.roles.map((r: any) => ({ name: r.name, slug: r.slug, about: r.about })));
  });

  it('an old category link opens the sector that replaced it', () => {
    for (const [old, now] of Object.entries(plan.oldToMain)) if (now) expect(currentSectorName(old), old).toBe(now);
    expect(currentSectorName('Security')).toBe('Security');
  });

  it('the fallback list and the guess from text use only sectors that exist', () => {
    const names = plan.sectors.map((s: any) => s.name);
    expect(STARTUP_CATEGORIES.map((c) => c.value)).toEqual(names);
    for (const text of ['payment and lending for banks', 'crop advice for farming', 'satellite launch', 'gpu inference for llm', 'robot arms', 'nft and defi']) expect(names, text).toContain(detectCategory(text));
  });

  it('every sector has a topic readers can follow, where there was one before', () => {
    const topicOf = (c: string, id: string) => topicForStartupCategory(c, [id])?.id;
    for (const [c, id] of [['Financial Services', 'fintech'], ['Developer & Data Tools', 'devtools'], ['Healthcare & Life Sciences', 'health'], ['Education', 'edtech'], ['Agriculture & Food', 'agritech'],
      ['Security', 'security'], ['HR & Workforce', 'hr'], ['Legal & Compliance', 'legal'], ['Marketing & Sales', 'marketing'], ['Energy & Climate', 'climate'], ['Government & Defense', 'gov'], ['Robotics & Hardware', 'robotics']])
      expect(topicOf(c, id), c).toBe(id);
  });

  it('the startup list writes no sector name of its own', () => {
    const src = read('components/StartupSearch.tsx');
    for (const old of Object.keys(plan.oldToMain)) if (old !== plan.oldToMain[old]) expect(src, old).not.toContain(`'${old}'`);
    expect(src).toContain('initialFacets?.category');
  });
});

describe('filters for sub-sector and AI role', () => {
  it('reads them from the address and drops an unknown role', () => {
    const q = (o: Record<string, string>) => parseDirectoryQuery((k) => o[k]);
    expect(q({ sub: 'payments', role: 'foundation-models' })).toMatchObject({ sub: 'payments', role: 'foundation-models' });
    expect(q({ role: 'x; drop' }).role).toBeUndefined();
  });

  it('a save goes through the one rule that keeps sector and sub-sector in step', () => {
    for (const f of ['../web/app/founder/startups/actions.ts', '../admin/app/(dashboard)/startups-dir/startup-form-actions.ts', '../../packages/database/listing-edits.ts']) expect(read(f), f).toContain('await fileStartup(');
    for (const f of ['../web/app/founder/startups/actions.ts', '../admin/app/(dashboard)/startups-dir/startup-form-actions.ts']) expect(read(f)).not.toMatch(/"(sectorId|aiRole)" = \$/);
  });
});
