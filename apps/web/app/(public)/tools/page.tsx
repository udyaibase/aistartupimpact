import { ToolMark } from '@/components/ui/DefaultMarks';
import { jsonLd } from "@/lib/json-ld";
import Link from 'next/link';
import { Metadata } from 'next';
import { generateItemListSchema, generateCollectionPageSchema, generateBreadcrumbSchema } from '@/lib/seo';
import FounderActionButton from '@/components/auth/FounderActionButton';
import ToolMiniCard, { type MiniTool } from '@/components/tools/ToolMiniCard';
import LegacyToolsQueryRedirect from '@/components/tools/LegacyToolsQueryRedirect';
import ToolTabs, { type ToolTab } from '@/components/tools/ToolTabs';
import { PriceChip } from '@/components/tools/ToolMiniCard';
import NextImage from 'next/image';
import IntentLink from '@/components/IntentLink';
import { compareHref } from '@/lib/tools/compare-slug';
import { Code, MessageSquare, GraduationCap, Video, Music, Zap, PenTool, Palette, Megaphone, BarChart3, DollarSign, Image, Bot, ShoppingCart, Scale, Shield, ChevronRight, Folder, Search, ArrowRight, Star, RefreshCw, Mic, Rocket, Check } from 'lucide-react';
import { getDirectoryToolsDirect, getToolCategoryTreeDirect, getTrendingToolsDirect, getRecentlyAddedToolsDirect, getEditorPicksDirect, getToolsHomeExtrasDirect, getToolLaunchesDirect } from '@/lib/db';
import UpvoteButton from '@/components/tools/UpvoteButton';
import ToolsHeroSearch from '@/components/tools/ToolsHeroSearch';
import { topRated } from '@/lib/tools/facets';
import { trimToSentence } from '@/lib/seo-utils';

// Admin edits refresh this page on demand (lib/revalidate.ts); the timer is a fallback.
export const revalidate = 300;

/** Tools in each row of this page. */
const ROW_SIZE = 8;

/** The tool count for titles: exact under 100, otherwise rounded down to the hundred with a "+", so it stays true. */
function toolCountLabel(n: number): string {
  if (n < 100) return String(n);
  return `${(Math.floor(n / 100) * 100).toLocaleString('en-IN')}+`;
}

export async function generateMetadata(): Promise<Metadata> {
  // The real number of listed tools (the same cached list the page uses), not a figure typed in by hand.
  const tools = (await getDirectoryToolsDirect().catch(() => [])) as any[];
  const count = toolCountLabel(tools.length);
  const description = `${count} AI tools reviewed and rated, with pricing, free trials, alternatives and side-by-side comparisons. No pay-to-play, no affiliate bias.`;
  const short = `${count} AI tools reviewed and rated, with pricing, alternatives and comparisons.`;
  return {
    title: `Best AI Tools Directory: ${count} Tools Reviewed and Rated`,
    description,
    alternates: { canonical: 'https://udyaibase.com/tools' },
    openGraph: {
      title: "Editor's Picks: Best AI Tools, Reviewed and Rated",
      description: short,
      type: 'website',
      url: 'https://udyaibase.com/tools',
      siteName: 'Udyaibase',
      images: [{ url: 'https://udyaibase.com/og-image.webp', width: 2250, height: 1181 }],
    },
    twitter: {
      card: 'summary_large_image',
      title: "Editor's Picks: Best AI Tools",
      description: short,
      creator: '@aikitstartup',
    },
  };
}


const CATEGORY_ICONS: Record<string, any> = {
  'code-development': Code,
  'customer-experience': MessageSquare,
  'education-research': GraduationCap,
  'video': Video,
  'audio-music': Music,
  'productivity-workspace': Zap,
  'writing-content': PenTool,
  'design-creative': Palette,
  'marketing-advertising': Megaphone,
  'sales-crm': BarChart3,
  'data-analytics': BarChart3,
  'finance-accounting': DollarSign,
  'image-generation-editing': Image,
  'ai-agents-infrastructure': Bot,
  'e-commerce': ShoppingCart,
  'legal-compliance': Scale,
  'security-it': Shield,
};

/** What a maker gets from listing a tool here. Each point is something the site does today. */
const SUBMIT_POINTS = [
  'A page for your tool with pricing, features, screenshots and user reviews',
  'A spot on the launch board, ranked by real upvotes',
  'Found by category, price and plain-language search, not just by name',
  'See views, website clicks, saves and upvotes in your founder dashboard',
];

/** Categories that get a full card near the top of the page. */
const FEATURED_CATEGORIES = 8;

/**
 * A category's icon, matched on words in its slug and name, so a renamed or new category still gets a sensible one.
 */
const CATEGORY_LOOKS: { match: RegExp; icon: any }[] = [
  { match: /writ|content|copy/, icon: PenTool },
  { match: /code|coding|develop|programm/, icon: Code },
  { match: /image|photo|art/, icon: Image },
  { match: /design|creative|logo/, icon: Palette },
  { match: /video|film|reel/, icon: Video },
  { match: /voice|speech|audio|music|podcast/, icon: Mic },
  { match: /productiv|workspace|meeting/, icon: Zap },
  { match: /data|analytic|sql/, icon: BarChart3 },
  { match: /customer|support|chatbot|experience/, icon: MessageSquare },
  { match: /market|advertis|seo/, icon: Megaphone },
  { match: /sales|crm|lead/, icon: BarChart3 },
  { match: /financ|account|invoice/, icon: DollarSign },
  { match: /educat|research|learn/, icon: GraduationCap },
  { match: /agent|infra|automat/, icon: Bot },
  { match: /commerce|shop|retail/, icon: ShoppingCart },
  { match: /legal|complian|contract/, icon: Scale },
  // "Security" or the word "IT" on its own (not "it" inside other words).
  { match: /secur|\bit\b/, icon: Shield },
];

function categoryLook(slug: string, name: string): { icon: any } {
  const text = `${slug} ${name}`.toLowerCase();
  return CATEGORY_LOOKS.find((c) => c.match.test(text)) || { icon: Folder };
}



const SECTION_TITLE = 'font-sora font-bold text-lg text-navy dark:text-white';
const TILE = 'rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 transition-colors hover:border-gray-300 dark:hover:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';

function Logo({ tool, size }: { tool: MiniTool; size: number }) {
  return (
    <span style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-700/50 bg-white dark:bg-gray-800">
      {tool.logoUrl ? (
        <NextImage src={tool.logoUrl} alt="" width={size} height={size} sizes={`${size}px`} className="h-full w-full object-cover" />
      ) : (
        <span className="font-sora text-sm font-bold text-gray-500 dark:text-gray-400"><ToolMark /></span>
      )}
    </span>
  );
}

/** A grid of tool cards: swiped sideways on a phone, a grid on wider screens. */
function ToolGrid({ tools }: { tools: MiniTool[] }) {
  return (
    <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
      {tools.map((t) => (
        <li key={t.id} className="w-[72%] shrink-0 snap-start sm:w-auto">
          <ToolMiniCard tool={t} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The AI Tools home: search, a few ways in (jobs, the tool of the week, short lists, categories, comparisons) and
 * a way on to the full list at /tools/all, which has the filters, sorting, pages and compare.
 */
export default async function ToolsPage() {
  const [picks, categoryTree, trending, recentlyAdded, editorPicks, launches] = await Promise.all([
    getDirectoryToolsDirect(),
    getToolCategoryTreeDirect(),
    getTrendingToolsDirect(ROW_SIZE),
    getRecentlyAddedToolsDirect(ROW_SIZE),
    getEditorPicksDirect(ROW_SIZE),
    getToolLaunchesDirect(5),
  ]);
  const all = picks as any[];
  const bySlug = new Map<string, any>(all.map((p) => [p.slug, p]));

  const best = topRated(all, ROW_SIZE) as MiniTool[];
  const free = topRated(all.filter((p) => String(p.pricing).toUpperCase() === 'FREE'), ROW_SIZE) as MiniTool[];

  // Tool of the week: the best-rated editor's pick, or with none, the best-rated tool. Two more beside it.
  const editors = (editorPicks as MiniTool[]).map((t) => (bySlug.get(t.slug) as MiniTool) || t);
  const spotlightPool = editors.length > 0 ? editors : best;
  const spotlight: (MiniTool & { verdict?: string }) | undefined = spotlightPool[0];
  const runnersUp = [...spotlightPool.slice(1), ...best].filter((t, i, a) => t.slug !== spotlight?.slug && a.findIndex((x) => x.slug === t.slug) === i).slice(0, 2);
  const extras = await getToolsHomeExtrasDirect(spotlight?.slug || null);
  // New launches have their own row further down, shown whenever there are any.
  const showLaunches = launches.tools.length > 0;

  const lists: { id: string; label: string; tools: MiniTool[]; seeAll?: { label: string; href: string } }[] = [
    { id: 'top', label: 'Top rated', tools: best, seeAll: { label: 'See all', href: '/tools/all' } },
    { id: 'trending', label: 'Trending', tools: (trending as MiniTool[]).slice(0, ROW_SIZE) },
    { id: 'new', label: 'New', tools: (recentlyAdded as MiniTool[]).slice(0, ROW_SIZE), seeAll: { label: 'See all new', href: '/tools/all?sort=newest' } },
    { id: 'free', label: 'Free', tools: free, seeAll: { label: 'See all free', href: '/tools/all?pricing=FREE' } },
  // The launch board already shows what is new, so the New tab is only there without it.
  ].filter((l) => l.tools.length > 0 && !(l.id === 'new' && showLaunches));
  const tabs: ToolTab[] = lists.map((l) => ({ id: l.id, label: l.label, seeAll: l.seeAll, panel: <ToolGrid tools={l.tools} /> }));

  // Tools per parent category, counted from the directory itself (the same numbers the list's filters show),
  // with each category's three best-rated tools.
  const inCategory = new Map<string, any[]>();
  for (const p of all) {
    const slug = p.parentCategorySlug || p.categorySlug;
    if (slug) inCategory.set(slug, [...(inCategory.get(slug) || []), p]);
  }
  const categories = (categoryTree as any[])
    .map((c: any) => ({ ...c, totalToolCount: inCategory.get(c.slug)?.length || 0, top: topRated(inCategory.get(c.slug) || [], 3) as MiniTool[] }))
    .filter((c: any) => c.totalToolCount > 0)
    .sort((a: any, b: any) => b.totalToolCount - a.totalToolCount);
  // The biggest categories get a full card near the top; the complete list stays further down.
  const featuredCategories = categories.slice(0, FEATURED_CATEGORIES);
  // Beside the search: what people are opening this week (or the best rated, when nothing is trending yet).
  const heroTrending = ((trending as MiniTool[]).length > 0 ? (trending as MiniTool[]) : best).slice(0, 6);

  // Side by side: the two best-rated tools of the same sub-category, one pair per big category. A parent category
  // mixes different jobs (meeting notes and email both sit under Productivity), so pairing across it compared
  // tools nobody would weigh against each other.
  const comparisons = categories
    .map((c: any) => {
      const bySub = new Map<string, any[]>();
      for (const t of inCategory.get(c.slug) || []) {
        const sub = t.categorySlug || c.slug;
        bySub.set(sub, [...(bySub.get(sub) || []), t]);
      }
      const group = [...bySub.values()].filter((g) => g.length >= 2).sort((x, y) => y.length - x.length)[0];
      if (!group) return null;
      const [a, b] = topRated(group, 2) as MiniTool[];
      return { a, b, category: (a.category as string) || (c.name as string) };
    })
    .filter((x: any): x is { a: MiniTool; b: MiniTool; category: string } => !!x)
    .slice(0, 6);

  const totalTools = all.length;
  const total = totalTools.toLocaleString('en-IN');
  const siteUrl = 'https://udyaibase.com';

  // The tools this page actually shows, once each, in the order they appear.
  const shown = Array.from(new Map([...(spotlight ? [spotlight] : []), ...runnersUp, ...(launches.tools as MiniTool[]), ...lists.flatMap((l) => l.tools)].map((t) => [t.slug, t])).values());
  const itemListSchema = generateItemListSchema({
    name: "Editor's Picks: Best AI Tools",
    description: "AI tools reviewed and rated by the Udyaibase editorial team.",
    url: `${siteUrl}/tools`,
    items: shown.map((t, i) => ({
      position: i + 1,
      name: t.name,
      url: `${siteUrl}/tools/${t.slug}`,
      description: t.tagline || '',
    })),
  });

  const collectionSchema = generateCollectionPageSchema({
    name: "Editor's Picks: Best AI Tools",
    description: "AI tools reviewed and rated by the Udyaibase editorial team. No pay-to-play, no affiliate bias.",
    url: `${siteUrl}/tools`,
  });

  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: siteUrl },
    { name: 'AI Tools', url: `${siteUrl}/tools` },
  ]);

  const spotlightRating = Number(spotlight?.rating ?? spotlight?.avgRating ?? 0);

  // Launches sit high on the page when there are some. An empty month moves the section down to just above the
  // submit card, so an empty box never pushes real tools down the page.
  const launchesSection = (
    <section aria-labelledby="tools-launches" className="mt-12 sm:mt-14">
      <div>
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="tools-launches" className={SECTION_TITLE}>
            Launching {launches.window === 'week' ? 'this week' : 'this month'}
          </h2>
          <Link href="/tools/all?sort=newest" className="shrink-0 text-sm font-semibold text-brand hover:underline font-jakarta">See all new</Link>
        </div>
        {launches.tools.length > 0 ? (
          <ol className="divide-y divide-gray-100 dark:divide-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
            {(launches.tools as (MiniTool & { upvoteCount?: number; categoryName?: string; categorySlug?: string })[]).map((t) => (
              <li key={t.slug} className="group/row flex items-center gap-4 px-4 py-4 transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-800/40 sm:px-5">
                <IntentLink href={`/tools/${t.slug}`} className="group flex min-w-0 flex-1 items-center gap-4 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  <span className="flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-800">
                    {t.logoUrl ? (
                      <NextImage src={t.logoUrl} alt="" width={56} height={56} sizes="56px" className="h-full w-full object-cover" />
                    ) : (
                      <span className="font-sora text-lg font-bold text-gray-500 dark:text-gray-400"><ToolMark /></span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-sora text-[15px] font-bold text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{t.name}</span>
                    <span className="mt-0.5 text-sm text-gray-600 dark:text-gray-400 font-jakarta line-clamp-1">{t.tagline}</span>
                    <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400 font-jakarta">
                      {t.categoryName && <span>{t.categoryName}</span>}
                      {t.categoryName && <span aria-hidden className="text-gray-300 dark:text-gray-600">•</span>}
                      <PriceChip pricing={t.pricingModel} />
                    </span>
                  </span>
                </IntentLink>
                <UpvoteButton toolSlug={t.slug} initialCount={t.upvoteCount || 0} size="stack" />
              </li>
            ))}
          </ol>
        ) : (
          <p className="rounded-xl border border-dashed border-gray-200 dark:border-gray-800 px-5 py-8 text-center text-sm text-gray-500 dark:text-gray-400 font-jakarta">
            Nothing launched this month yet. Yours could be first.
          </p>
        )}
      </div>

    </section>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-6 sm:py-8 sm:pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemListSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />
      <LegacyToolsQueryRedirect />

      {/* Hero: one contained panel, search in the middle, real tools under it */}
      <header className="relative overflow-hidden rounded-2xl border border-gray-200/80 dark:border-gray-800 bg-white dark:bg-gray-900/40 px-4 pb-6 pt-7 sm:px-10 sm:pb-14 sm:pt-16">
        {/* Faint dot grid, fading out towards the edges */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-60 dark:opacity-30 [background-image:radial-gradient(rgba(100,116,139,0.25)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:radial-gradient(ellipse_at_center,black_35%,transparent_75%)]"
        />
        <div className="relative mx-auto max-w-4xl text-center">
          <p className="flex flex-wrap items-center justify-center gap-x-1.5 sm:gap-x-2 gap-y-1 text-xs sm:text-[13px] font-medium text-gray-600 dark:text-gray-400 font-jakarta">
            <span className="whitespace-nowrap"><span className="font-semibold text-navy dark:text-white tabular-nums">{total}</span> AI tools</span>
            <span aria-hidden className="text-gray-300 dark:text-gray-600">/</span>
            <span className="whitespace-nowrap"><span className="font-semibold text-navy dark:text-white tabular-nums">{categories.length}</span> categories</span>
            {launches.total > 0 && (
              <>
                <span aria-hidden className="text-gray-300 dark:text-gray-600">/</span>
                <span className="whitespace-nowrap"><span className="font-semibold text-navy dark:text-white tabular-nums">{launches.total}</span> new {launches.window === 'week' ? 'this week' : 'this month'}</span>
              </>
            )}
          </p>
          <h1 className="mt-3 sm:mt-4 font-sora font-extrabold text-[26px] sm:text-5xl lg:text-[54px] text-navy dark:text-white leading-[1.12] sm:leading-[1.05] tracking-[-0.02em]">
            Find the right AI tool.
            <span className="block text-brand">Not just the most popular one.</span>
          </h1>
          <p className="mx-auto mt-3 sm:mt-5 max-w-xl text-sm sm:text-lg leading-relaxed text-gray-600 dark:text-gray-400 font-jakarta">
            Search by the job you need done. Compare price, features and ratings side by side.
          </p>
        </div>

        <div className="relative">
          <ToolsHeroSearch categories={categories.map((c: any) => ({ slug: c.slug, name: c.name }))} />
        </div>

        {/* Trending tools, as logo chips: real products the moment the page opens */}
        {heroTrending.length > 0 && (
          <div className="relative mx-auto mt-5 sm:mt-8 max-w-4xl border-t border-gray-200 dark:border-gray-800 pt-4 sm:pt-6">
            <p className="text-center text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-gray-400 font-jakarta">Trending this week</p>
            <ul className="-mx-4 mt-2.5 sm:mt-3 flex items-center gap-1.5 overflow-x-auto px-4 pb-0.5 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-center sm:gap-2 sm:overflow-visible sm:px-0">
              {heroTrending.map((t) => (
                <li key={t.slug}>
                  <IntentLink
                    href={`/tools/${t.slug}`}
                    className="group inline-flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-0.5 pl-0.5 pr-2.5 sm:py-1 sm:pl-1 sm:pr-3 transition-colors hover:border-gray-400 dark:hover:border-gray-500"
                  >
                    <span className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800 text-[10px] font-bold text-gray-500">
                      {t.logoUrl ? <NextImage src={t.logoUrl} alt="" width={24} height={24} sizes="24px" className="h-full w-full object-cover" /> : <ToolMark />}
                    </span>
                    <span className="whitespace-nowrap text-xs sm:text-[13px] font-semibold text-navy dark:text-white font-jakarta transition-colors group-hover:text-brand">{t.name}</span>
                  </IntentLink>
                </li>
              ))}
            </ul>
          </div>
        )}
      </header>

      {/* Categories: each one a short leaderboard of its best-rated tools */}
      {featuredCategories.length > 0 && (
        <section aria-labelledby="tools-pick" className="mt-12 sm:mt-16">
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 id="tools-pick" className={SECTION_TITLE}>Browse by category</h2>
            {categories.length > featuredCategories.length && (
              <a href="#tools-categories" className="shrink-0 text-sm font-semibold text-brand hover:underline font-jakarta">
                All {categories.length} categories
              </a>
            )}
          </div>
          <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {featuredCategories.map((cat: any) => {
              const Icon = CATEGORY_ICONS[cat.slug] || categoryLook(cat.slug, cat.name).icon;
              const href = `/tools/category/${cat.slug}`;
              return (
                <li key={cat.slug} className="w-[82%] shrink-0 snap-start sm:w-auto">
                  <div className="flex h-full flex-col rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 transition-colors hover:border-gray-300 dark:hover:border-gray-700">
                    {/* Header */}
                    <Link href={href} className="group flex items-center gap-3 border-b border-gray-100 dark:border-gray-800 px-4 py-3.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors group-hover:bg-brand group-hover:text-white">
                        <Icon className="h-[18px] w-[18px]" aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <h3 className="font-sora font-bold text-[15px] text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{cat.name}</h3>
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-jakarta">{cat.totalToolCount} {cat.totalToolCount === 1 ? 'tool' : 'tools'}</span>
                      </span>
                    </Link>

                    {/* Its best-rated tools */}
                    <ol className="flex-1 px-2 py-1.5">
                      {cat.top.map((t: MiniTool, i: number) => {
                        const r = Number(t.rating ?? t.avgRating ?? 0);
                        return (
                          <li key={t.slug}>
                            <IntentLink href={`/tools/${t.slug}`} className="group flex items-center gap-2.5 rounded-md px-2 py-2 transition-colors hover:bg-gray-50 dark:hover:bg-gray-800/60">
                              <span className="w-3 shrink-0 text-center text-[11px] font-semibold tabular-nums text-gray-400" aria-hidden>{i + 1}</span>
                              <Logo tool={t} size={32} />
                              <span className="min-w-0 flex-1">
                                <span className="font-jakarta text-[13px] font-semibold text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{t.name}</span>
                                <span className="text-xs text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">{t.tagline}</span>
                              </span>
                              {r > 0 && (
                                <span className="flex shrink-0 items-center gap-0.5 text-xs font-bold tabular-nums text-gray-600 dark:text-gray-300">
                                  <Star className="h-3 w-3 fill-yellow-500 text-yellow-500" aria-hidden /> {r.toFixed(1)}
                                </span>
                              )}
                            </IntentLink>
                          </li>
                        );
                      })}
                    </ol>

                    {/* Footer */}
                    <Link href={href} className="group flex items-center justify-between border-t border-gray-100 dark:border-gray-800 px-4 py-2.5 text-[13px] font-semibold text-gray-600 dark:text-gray-300 font-jakarta transition-colors hover:text-brand">
                      {cat.totalToolCount > cat.top.length ? `See all ${cat.totalToolCount} ${cat.name} tools` : `Open ${cat.name}`}
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Tool of the week: one card. The editors' pick on the left, two more picks on the right behind a thin line. */}
      {spotlight && (
        <section aria-labelledby="tools-spotlight" className="mt-8 sm:mt-12">
          <div className="mb-3 flex items-baseline justify-between gap-3 sm:mb-4">
            <h2 id="tools-spotlight" className={SECTION_TITLE}>Tool of the week</h2>
            <span className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Chosen by our editors</span>
          </div>
          <div className={`grid overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 ${runnersUp.length > 0 ? 'lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]' : ''}`}>
            <IntentLink
              href={`/tools/${spotlight.slug}`}
              className={`group grid min-w-0 items-stretch transition-colors hover:bg-gray-50/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:hover:bg-gray-800/40 ${extras.screenshot ? 'sm:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]' : ''}`}
            >
              <div className="flex min-w-0 flex-col p-5 sm:p-7">
                <div className="flex items-center gap-3.5">
                  <Logo tool={spotlight} size={52} />
                  <div className="min-w-0">
                    <h3 className="font-sora text-xl sm:text-[22px] font-extrabold leading-tight tracking-[-0.02em] text-navy dark:text-white line-clamp-1">{spotlight.name}</h3>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">
                      <span>{spotlight.parentCategory || spotlight.category || spotlight.categoryName}</span>
                      {spotlightRating > 0 && (
                        <span className="inline-flex items-center gap-1 font-bold text-gray-700 dark:text-gray-200">
                          <Star className="h-3.5 w-3.5 fill-yellow-500 text-yellow-500" aria-hidden /> {spotlightRating.toFixed(1)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <p className="mt-4 max-w-[52ch] flex-1 text-[15px] leading-relaxed text-gray-600 dark:text-gray-300 font-jakarta line-clamp-3">
                  {/* The description arrives cut at 130 characters; end it on a word, not mid-word */}
                  {spotlight.verdict ? trimToSentence(spotlight.verdict, 125) : spotlight.tagline}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                  <PriceChip pricing={spotlight.pricing ?? spotlight.pricingModel} />
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand font-jakarta">
                    View tool <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                  </span>
                </div>
              </div>
              {extras.screenshot && (
                <div className="relative min-h-[180px] border-t border-gray-100 bg-gray-100 dark:border-gray-800 dark:bg-gray-800 sm:border-l sm:border-t-0">
                  {/* Plain img, as on the tool page: screenshots can sit on any host */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={extras.screenshot} alt={`${spotlight.name} screenshot`} loading="eager" decoding="async" className="absolute inset-0 h-full w-full object-cover object-top" />
                </div>
              )}
            </IntentLink>

            {runnersUp.length > 0 && (
              <div className="flex min-w-0 flex-col border-t border-gray-100 p-2 dark:border-gray-800 lg:border-l lg:border-t-0 sm:p-3">
                <p className="px-3 pb-1 pt-2.5 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">Also worth a look</p>
                <ul className="flex flex-1 flex-col justify-center">
                  {runnersUp.map((t) => {
                    const r = Number(t.rating ?? t.avgRating ?? 0);
                    return (
                      <li key={t.slug}>
                        <IntentLink href={`/tools/${t.slug}`} className="group flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-gray-800/60">
                          <Logo tool={t} size={40} />
                          <div className="min-w-0 flex-1">
                            <h3 className="flex items-center gap-2 font-sora text-[15px] font-bold text-navy dark:text-white">
                              <span className="truncate">{t.name}</span>
                              {r > 0 && (
                                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-300 font-jakarta">
                                  <Star className="h-3.5 w-3.5 fill-yellow-500 text-yellow-500" aria-hidden /> {r.toFixed(1)}
                                </span>
                              )}
                            </h3>
                            <p className="mt-0.5 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">{t.tagline}</p>
                          </div>
                          <ArrowRight className="h-4 w-4 shrink-0 text-gray-300 transition-colors group-hover:text-brand dark:text-gray-600" aria-hidden />
                        </IntentLink>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* New launches, Product Hunt style: here when there are some */}
      {showLaunches && launchesSection}

      {/* Short lists, one at a time */}
      <ToolTabs tabs={tabs} heading="Tools to start with" />

      {/* Categories */}
      {categories.length > FEATURED_CATEGORIES && (
        <section aria-labelledby="tools-categories" className="mt-10 sm:mt-12">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="tools-categories" className={SECTION_TITLE}>All categories</h2>
            <span className="text-xs sm:text-sm text-gray-400 font-jakarta">{categories.length} categories</span>
          </div>
          <ul className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {categories.map((cat: any) => {
              const Icon = CATEGORY_ICONS[cat.slug] || categoryLook(cat.slug, cat.name).icon;
              return (
                <li key={cat.slug}>
                  <Link href={`/tools/category/${cat.slug}`} className={`${TILE} group flex h-full flex-col gap-3 p-3 sm:p-4`}>
                    <div className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400 transition-colors group-hover:text-brand" aria-hidden />
                      <h3 className="min-w-0 flex-1 font-sora font-semibold text-xs sm:text-sm text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{cat.name}</h3>
                      <ChevronRight className="hidden h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600 transition-colors group-hover:text-brand sm:block" aria-hidden />
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-400 font-jakarta">{cat.totalToolCount} {cat.totalToolCount === 1 ? 'tool' : 'tools'}</span>
                      <span className="flex -space-x-1.5" aria-hidden>
                        {cat.top.map((t: MiniTool) => (
                          <span key={t.slug} className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-md border border-white dark:border-gray-900 bg-gray-100 dark:bg-gray-800 text-[10px] font-bold text-gray-500 dark:text-gray-400">
                            {t.logoUrl ? <NextImage src={t.logoUrl} alt="" width={24} height={24} sizes="24px" className="h-full w-full object-cover" /> : <ToolMark />}
                          </span>
                        ))}
                      </span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Side by side */}
      {comparisons.length > 0 && (
        <section aria-labelledby="tools-compare" className="mt-10 sm:mt-12">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 id="tools-compare" className={SECTION_TITLE}>Popular comparisons</h2>
            <span className="text-xs sm:text-sm text-gray-400 font-jakarta">Side by side</span>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-3">
            {comparisons.map((c) => (
              <li key={`${c.a.slug}-${c.b.slug}`}>
                <Link href={compareHref([c.a.slug, c.b.slug])} className={`${TILE} group flex h-full items-center gap-3 p-3 sm:p-4`}>
                  <span className="flex -space-x-2">
                    <Logo tool={c.a} size={32} />
                    <Logo tool={c.b} size={32} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-sora font-semibold text-[15px] sm:text-sm text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{c.a.name} vs {c.b.name}</span>
                    <span className="block text-xs text-gray-400 font-jakarta line-clamp-1">{c.category}</span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600 transition-colors group-hover:text-brand" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* To the full list */}
      <section aria-labelledby="tools-all" className="mt-10 sm:mt-12 flex flex-col items-start justify-between gap-4 rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 id="tools-all" className={SECTION_TITLE}>Looking for something specific?</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 font-jakarta">Filter every tool by category, price and features, and compare up to three side by side.</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Link href="/tools/all" className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-brand px-5 text-sm font-semibold text-white font-jakarta transition-opacity hover:opacity-90">
            Browse all {total} tools <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>

      {/* No launches yet: the "yours could be first" note sits here, next to the card that asks makers to submit */}
      {!showLaunches && launchesSection}

      {/* For makers: the last thing on the page, just above the footer */}
      <section aria-labelledby="tools-submit" className="mt-10 sm:mt-16 overflow-hidden rounded-xl sm:rounded-2xl bg-navy dark:bg-gray-900 dark:border dark:border-gray-800 text-white">
        <div className="grid gap-4 p-5 sm:gap-8 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-7">
            <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-white/60 font-jakarta">For makers</p>
            <h2 id="tools-submit" className="mt-1.5 sm:mt-2 font-sora text-lg sm:text-3xl font-bold leading-snug sm:leading-tight">
              Built an AI tool? Put it in front of people choosing one.
            </h2>
            <ul className="mt-6 hidden gap-x-8 gap-y-3 text-sm text-white/80 font-jakarta sm:grid sm:grid-cols-2">
              {SUBMIT_POINTS.map((p) => (
                <li key={p} className="flex gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="lg:col-span-5 lg:border-l lg:border-white/10 lg:pl-12">
            {/* Phones: one short line instead of the four points */}
            <p className="text-sm leading-relaxed text-white/70 font-jakarta sm:hidden">
              Free to list. Get a tool page, a spot on the launch board and your own stats. Reviewed in 2 to 3 business days.
            </p>
            <div className="hidden sm:block">
              <p className="font-sora text-lg font-bold">List it free</p>
              <p className="mt-1 text-sm text-white/70 font-jakarta">
                Add your tool in a few minutes. Our team reviews every submission within 2 to 3 business days.
              </p>
            </div>
            <FounderActionButton
              href="/founder/tools/new"
              className="mt-4 sm:mt-5 inline-flex min-h-[44px] sm:min-h-[48px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-brand px-6 text-sm font-semibold text-white font-jakarta transition-opacity hover:opacity-90"
            >
              Submit your tool <ArrowRight className="h-4 w-4" aria-hidden />
            </FounderActionButton>
          </div>
        </div>
      </section>
    </div>
  );
}
