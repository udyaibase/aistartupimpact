import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { sortStages } from '@/lib/startups/hub';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

describe('startup stages on the /startups home', () => {
  it('are listed in the order a company grows through them', () => {
    const out = sortStages([
      { name: 'SERIES_B', count: 2 },
      { name: 'IDEA', count: 1 },
      { name: 'SEED', count: 4 },
      { name: 'BOOTSTRAPPED', count: 2 },
      { name: 'PRE_SERIES_A', count: 2 },
    ]);
    expect(out.map((s) => s.name)).toEqual(['BOOTSTRAPPED', 'IDEA', 'SEED', 'PRE_SERIES_A', 'SERIES_B']);
  });
  it('keeps an unknown stage instead of dropping it', () => {
    expect(sortStages([{ name: 'SOMETHING_NEW', count: 1 }, { name: 'SEED', count: 1 }]).map((s) => s.name)).toEqual(['SEED', 'SOMETHING_NEW']);
  });
});

describe('the startup directory is two pages', () => {
  const hub = src('app/(public)/startups/page.tsx');
  const all = src('app/(public)/startups/all/page.tsx');

  it('the full searchable list lives at /startups/all with its own canonical address', () => {
    expect(all).toContain('<StartupSearch');
    expect(all).toContain("canonical: 'https://udyaibase.com/startups/all'");
    expect(hub).not.toContain('<StartupSearch');
  });

  it('old /startups links with filters are sent to the full list with the same filters', () => {
    expect(hub).toContain('<LegacyStartupsQueryRedirect />');
    const redirect = src('components/startups/LegacyStartupsQueryRedirect.tsx');
    expect(redirect).toContain('router.replace(`/startups/all${window.location.search}`)');
    for (const key of ['q', 'stage', 'category', 'city', 'funding', 'sort']) expect(redirect).toContain(`'${key}'`);
    expect(src('app/(public)/india-ai/cities/[slug]/page.tsx')).toContain('/startups/all?city=');
  });

  it('both pages are in the sitemap and refreshed on edits', () => {
    expect(src('app/(public)/startups/sitemap.ts')).toContain('${SITE_URL}/startups/all');
    expect(src('lib/revalidate.ts')).toContain("startups: ['/startups', '/startups/all']");
  });

  it('the home has its browsing sections, each hidden when it has nothing to show', () => {
    for (const id of ['startups-sectors', 'startups-latest', 'startups-hiring', 'startups-cities', 'startups-stages', 'startups-stories', 'startups-new', 'startups-all', 'startups-submit']) {
      expect(hub).toContain(`id="${id}"`);
    }
    // Funding rounds show once, in the hero card; when there are none it lists the newest startups instead.
    expect(hub).toContain('hub.rounds.length\n    ? {');
    expect(hub).not.toContain('id="startups-funded"');
    expect(hub).toContain('hub.hiring.length > 0 &&');
    expect(hub).toContain('hub.stories.length > 0 &&');
  });

  it('shows no upvotes, star ratings or side-by-side compare for companies', () => {
    expect(hub).not.toMatch(/UpvoteButton|<Star\b|compare/i);
  });

  it('the founder banner is the last section and only claims what the site does', () => {
    expect(hub.indexOf('id="startups-submit"')).toBeGreaterThan(hub.indexOf('id="startups-all"'));
    // The review time is said on phones (short line) and on larger screens (beside the button).
    expect(hub.match(/Reviewed in 2 to 3 business days\./g)?.length).toBe(2);
    // The same promise is made to the founder on the card they see after submitting.
    expect(src('components/founder/StartupForm.tsx')).toMatch(/within 2.3 business days/);
    expect(src('app/founder/analytics/page.tsx')).toContain(`"entityType" = 'STARTUP'`);
  });
});

describe('the hub only shows live startups and open jobs', () => {
  const lib = src('lib/startups/hub.ts');
  it('every query is limited to approved, not deleted startups', () => {
    expect(lib).toContain('const LIVE = sql`s."deletedAt" IS NULL AND s."isApproved" = true`;');
    expect(lib.match(/WHERE \$\{LIVE\}/g)?.length).toBeGreaterThanOrEqual(8);
  });
  it('counts a job only while it is open, not held and not expired', () => {
    expect(lib).toContain(`jl.status = 'OPEN' AND jl."moderationHold" = false AND jl."deletedAt" IS NULL`);
    expect(lib).toContain(`(jl."expiresAt" IS NULL OR jl."expiresAt" > NOW())`);
  });
  it('leaves sponsored posts out of the news', () => {
    expect(lib).toContain("a.type::text IN ('STORY', 'FOUNDER_STORY', 'NEWS', 'STARTUP_UPDATE')");
  });
});

describe('the filter sidebar on the full startup list', () => {
  const dir = src('lib/startups/directory.ts');
  const list = src('components/StartupSearch.tsx');
  const sidebar = src('components/startups/StartupFilterSidebar.tsx');

  it('counts each filter with the other filters applied but not its own', () => {
    // Counting the sectors also ignores the chosen sub-sector, which belongs to one sector only.
    expect(dir).toContain("baseWhere({ ...f, [key]: undefined, ...(key === 'category' && { sub: undefined }) }, null)");
    // With a text search the matching startups are found once, and all eight counts read from that list.
    expect(dir).toContain('WITH matched AS MATERIALIZED (SELECT s.* FROM "Startup" s WHERE s."deletedAt" IS NULL AND s."isApproved" = true AND ${text.where})');
    for (const key of ['category', 'sub', 'role', 'stage', 'city', 'employeeRange', 'country', 'businessType', 'status']) {
      expect(dir).toContain(`without('${key}')`);
    }
  });

  it('counts only on the first page, and the list still works if counting fails', () => {
    expect(dir).toContain('withCounts && qy.facets ? facetCounts(f, text, funding) : null');
    expect(dir).toMatch(/console\.error\('startup facets error:'[\s\S]*?return null;/);
    expect(list).toContain("if (page === 1) params.set('facets', '1');");
    expect(src('app/api/startups/search/route.ts')).toContain('...(facets && { facets })');
  });

  it('is shown from 1024px up, where it replaces the sector pills and the Filters button', () => {
    expect(list).toContain('{isDesktop && (\n        <StartupFilterSidebar');
    expect(list).toContain('className="order-2 sm:order-1 min-w-0 lg:hidden');
    expect(list).toContain('className={`relative lg:hidden flex');
  });

  it('hides options that would give no startups, unless picked, and clears an option when picked again', () => {
    expect(sidebar).toContain("(countOf.get(v.toLowerCase()) ?? 0) > 0 || v === group.value");
    expect(sidebar).toContain("onClick={() => onChange(on ? '' : v)}");
  });
});

describe('sticky parts never sit under the site header or the search bar', () => {
  it('both list sidebars start below the measured search bar, not a fixed guess', () => {
    expect(src('components/StartupSearch.tsx')).toContain('top={bar.headerOffset + barHeight + 12}');
    expect(src('components/ToolsListWithComparison.tsx')).toContain('top: bar.headerOffset + barHeight + 12');
  });
  it('the tool page side column clears the 112px header', () => {
    expect(src('app/(public)/tools/[slug]/page.tsx')).toContain('lg:sticky lg:top-32');
  });
  it('header links stay on one line at laptop widths', () => {
    expect(src('components/layout/NavMenus.tsx')).toContain('px-2 xl:px-3 py-2 whitespace-nowrap');
  });
});

describe('the startups hub has its own look, not a copy of the tools hub', () => {
  const hub = src('app/(public)/startups/page.tsx');
  it('uses the plain hero: search on the left, latest funding rounds on the right', () => {
    expect(hub).toContain('<StartupsHeroSearch sectors={hub.sectorList.map((x) => x.name)} tone="plain" />');
    expect(hub).toContain("label: 'Latest funding rounds'");
    expect(hub).not.toContain('AI startup tracker');
  });
  it('shows the biggest sector as a tall card, the next seven as small cards, and a link to all of them', () => {
    expect(hub).toContain('const [topSector, ...restSectors] = hub.sectorList;');
    expect(hub).toContain('const gridSectors = restSectors.slice(0, 7);');
    // Phones show five small cards; the link to every sector is always there.
    expect(hub).toContain("i >= 5 ? 'hidden sm:block'");
    expect(hub).toContain('All {hub.sectorCount} sectors');
  });
});

describe('cities and funding stages on the startups hub', () => {
  const hub = src('app/(public)/startups/page.tsx');
  const lib = src('lib/startups/hub.ts');
  it('ranks cities with a share of the startups that have a city', () => {
    expect(hub).toContain('<CityCard rows={cityRows} base={hub.withCity || total}');
    expect(lib).toContain(`COUNT(*) FILTER (WHERE COALESCE(trim(s."headquartersCity"), '') <> '')::int AS "withCity"`);
  });
  it('counts as raised only startups past the idea stage, and keeps bootstrapped apart', () => {
    expect(hub).toContain("ladder.filter((r) => r.label !== 'Idea').reduce((n, r) => n + r.count, 0)");
    expect(hub).toContain("off: x.name === 'BOOTSTRAPPED'");
  });
});
