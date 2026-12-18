import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { startupCategoryFor } from '@/lib/search/understand';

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

describe('startup filing list', () => {
  const filing = JSON.parse(read('../../packages/database/startup-filing.json')).startups;
  const subOf = new Map<string, string>(plan.sectors.flatMap((s: any) => s.subs.map((x: any) => [x.slug, s.slug])));
  const roles = new Set(plan.roles.map((r: any) => r.slug));

  it('files every startup once, under a sub-sector of its sector, with a known AI role', () => {
    expect(new Set(filing.map((f: any) => f.slug)).size).toBe(filing.length);
    for (const f of filing) {
      expect(subOf.get(f.sub), f.slug).toBe(f.sector);
      expect(roles.has(f.role), f.slug).toBe(true);
    }
  });

  it('leaves no sector holding more than a fifth of the directory', () => {
    const count = new Map<string, number>();
    for (const f of filing) count.set(f.sector, (count.get(f.sector) ?? 0) + 1);
    expect(Math.max(...count.values()) / filing.length).toBeLessThan(0.2);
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
