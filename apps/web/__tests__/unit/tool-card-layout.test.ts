import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const list = src('components/ToolsListWithComparison.tsx');
const grid = list.slice(list.indexOf("{viewMode === 'grid' && ("), list.indexOf('LIST VIEW'));

/** The tool card on the "all tools" page, as approved on 17 December 2026. */
describe('tool card layout', () => {
  it('the save icon sits in the top right corner, not in the footer', () => {
    const corner = grid.indexOf('absolute right-2.5 top-2.5');
    const save = grid.indexOf('<BookmarkButton type="tool"');
    const footer = grid.indexOf('Footer: rating on the left');
    expect(corner).toBeGreaterThan(-1);
    expect(save).toBeGreaterThan(corner);
    expect(save).toBeLessThan(footer);
    expect(grid.match(/<BookmarkButton /g)?.length).toBe(1);
    // Room is kept beside the name so the icon never covers it.
    expect(grid).toContain('flex items-start gap-3 pr-9');
  });

  it('the price is the first chip in the tag row, not in the header', () => {
    const tags = grid.indexOf('min-h-[22px]');
    const price = grid.indexOf('<PriceChip pricing={tool.pricing} />');
    expect(price).toBeGreaterThan(tags);
    expect(grid.match(/<PriceChip /g)?.length).toBe(1);
  });

  it('the footer has the rating, then upvote with its count, then compare', () => {
    const footer = grid.slice(grid.indexOf('Footer: rating on the left'));
    expect(footer).toContain('<UpvoteButton toolSlug={tool.slug} size="sm" initialCount={tool.upvoteCount ?? 0} showCount />');
    expect(footer.indexOf('<UpvoteButton')).toBeLessThan(footer.indexOf('Compare</>'));
  });

  it('the upvote count is shown only once there are enough upvotes to mean something', () => {
    const b = src('components/tools/UpvoteButton.tsx');
    expect(b).toContain('{showCount && count >= THRESHOLD && <span');
  });

  it('free, freemium and open source read green; other prices stay grey', () => {
    const c = src('components/tools/ToolMiniCard.tsx');
    expect(c).toContain("const free = kind === 'FREE' || kind === 'OPEN_SOURCE' || kind === 'FREEMIUM';");
  });
});

/** Scrolling showed the list in a band above the stuck search bar, around the floating site header. */
describe('sticky search bar backdrop', () => {
  it.each([
    'components/ToolsListWithComparison.tsx',
    'components/StartupSearch.tsx',
    'components/shared/StickySearchBar.tsx',
  ])('%s: once stuck, the backdrop reaches up behind the site header', (file) => {
    const c = src(file);
    expect(c).toContain('top: bar.stuck ? -bar.headerOffset : 0');
    expect(c).toContain('absolute bottom-0 -left-[100vw] -right-[100vw] -z-10');
    expect(c).not.toContain('absolute inset-y-0 -left-[100vw]');
  });
});

/** Event cards, as approved on 17 December 2026: the ticket layout for every event. */
describe('event card layouts', () => {
  const c = src('components/events/EventListClient.tsx');
  it('every event gets the ticket layout; only a featured one carries the Featured chip', () => {
    expect(c).not.toContain('if (event.featured) {');
    expect(c).toContain('border-dashed');
    expect(c).toContain('{event.featured && <span');
  });
  it('the save icon is in the top right corner ', () => {
    expect(c).toContain('sm:right-2.5 sm:top-2.5');
    expect(c.match(/<BookmarkButton /g)?.length).toBe(1);
  });
  it('an event with no picture shows its date in that space', () => {
    expect(c).toContain('const hasCover = !!event.coverImageUrl && !broken;');
  });
  it('the place is said once, and an outside event claims no price', () => {
    expect(c).not.toContain("'In Person' : event.format === 'VIRTUAL' ? 'Virtual'");
    expect(c).toContain('price: isExternal ? null : eventPriceLabel([event.minPricePaise, event.maxPricePaise])');
  });
});

/** Home page, 17 December 2026. */
describe('home page lists', () => {
  it('latest jobs take one job from each company before anyone gets a second place', () => {
    const h = src('lib/home.ts');
    expect(h).toContain('PARTITION BY jl."employerId"');
    expect(h).toContain('ORDER BY q."companyTurn" ASC');
  });
  it('new tool launches come before the popular tools', () => {
    const p = src('app/(public)/page.tsx');
    expect(p.indexOf('<Launches ')).toBeGreaterThan(-1);
    expect(p.indexOf('<Launches ')).toBeLessThan(p.indexOf('<Tools '));
  });
  it('the popular tools card keeps its column inside the phone screen', () => {
    expect(src('components/home/HomeSections.tsx')).toContain('grid grid-cols-[minmax(0,1fr)] overflow-hidden lg:grid-cols-[276px_minmax(0,1fr)]');
  });
});

/** On phones a western city's label ran off the left of the map card and was cut away. */
describe('home map city labels', () => {
  const h = src('components/home/HomeHero.tsx');
  it('each label is measured against the card and moved to a side where it fits', () => {
    expect(h).toContain("map.querySelectorAll<HTMLElement>('[data-city-label]')");
    expect(h).toContain('const fitsLeft = cx - gap - w >= lo;');
    expect(h).toContain('const fitsRight = cx + gap + w <= hi;');
  });
  it('it is measured again when the layer, the chosen city or the card width changes', () => {
    expect(h).toContain('}, [labelKey]);');
    expect(h).toContain('ro.observe(card);');
  });
});

/** The card said "AI Assistants & Chat" and the tool's page said only "General AI Assistants": two names for one place. */
describe('tool page and tool card name the same category', () => {
  const page = src('app/(public)/tools/[slug]/page.tsx');
  it('the page shows the main category, the same one the card shows', () => {
    expect(page).toContain('{(mainCategory || tool.categoryName) && <span className={QUIET_BADGE}>{mainCategory || tool.categoryName}</span>}');
    expect(src('components/ToolsListWithComparison.tsx')).toContain('{tool.parentCategory || tool.category}');
  });
  it('category links filter by main category and subcategory, never the subcategory alone', () => {
    expect(page).toContain('`/tools/all?category=${tool.parentCategorySlug}&sub=${tool.categorySlug}`');
    expect(page).not.toContain('<Link href={`/tools/all?category=${tool.categorySlug}`}');
  });
});


describe('tool categories: a standard structure that grows', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  const page = read('app/(public)/tools/category/[slug]/page.tsx');

  it('sends an old category link to the category that replaced it, permanently', () => {
    expect(page).toContain('= ANY("previousSlugs")');
    expect(page).toContain('permanentRedirect(`/tools/category/${movedTo}`)');
  });

  it('gives an empty category no page and an empty subcategory no tab', () => {
    expect(page).toContain('if (!hasTools) notFound();');
    expect(page).toContain('subcategories={shownSubcategories.map(');
  });

  it('refreshes a category page within half an hour, not a day', () => {
    expect(page).toContain('export const revalidate = 1800;');
  });

  it('lists only categories that have a tool in the sitemap and in the filters', () => {
    expect(read('app/(public)/tools/category/sitemap.ts')).toContain("t.status IN ('APPROVED', 'FEATURED') AND (tc.id = c.id OR tc.\"parentId\" = c.id)");
    expect(read('lib/db.ts')).toContain('WHERE c.level = 1 AND c."isActive" = true AND EXISTS (');
  });

  it('never creates a category from a tool submission, and never files a tool under a random one', () => {
    const actions = read('app/founder/tools/actions.ts');
    expect(actions).not.toContain('INSERT INTO "ToolCategory"');
    expect(actions).not.toContain('SELECT id FROM "ToolCategory" LIMIT 1');
    expect(actions).toContain("error: 'Choose a category for your tool.'");
  });

  it('keeps the approved structure complete: every subcategory has a main category and a link of its own', () => {
    const plan = JSON.parse(read('../../packages/database/tool-category-structure.json'));
    const mains = new Set(plan.mains.map((m: any) => m.slug));
    const links = [...plan.mains, ...plan.subs].map((c: any) => c.slug);
    expect(plan.mains).toHaveLength(25);
    expect(plan.subs).toHaveLength(341);
    expect(new Set(links).size).toBe(links.length);
    for (const s of plan.subs) expect(mains.has(s.main)).toBe(true);
    for (const r of plan.retire) expect(links).toContain(r.to);
  });
});

describe('tool page: follow and upvote fill their row', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
  const page = read('app/(public)/tools/[slug]/page.tsx');

  it('shows them as two equal halves in the side card', () => {
    expect(page).toContain('<div className="mt-2 grid grid-cols-2 gap-2">');
    expect(page).toContain('<FollowButton kind="tool" slug={tool.slug} name={tool.name} fill />');
  });

  it('on phones gives the main button the full width and keeps follow, upvote and the menu on one row', () => {
    expect(page).toContain('className="h-10 w-full justify-center text-sm"');
    expect(page).toContain('grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]');
  });

  it('gives both buttons the same height, and a width that fills when asked', () => {
    expect(read('components/tools/UpvoteButton.tsx')).toContain("inline-flex h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg");
    expect(read('components/startups/FollowButton.tsx')).toContain("fill ? 'w-full rounded-lg px-3'");
  });
});
