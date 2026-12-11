import Link from 'next/link';
import NextImage from 'next/image';
import { Metadata } from 'next';
import {
  ArrowRight, BadgeCheck, Bot, Briefcase, Building2, Check, Code, Cpu, Folder, GraduationCap, HandHeart, HeartPulse,
  Leaf, MapPin, Megaphone, Scale, Server, Shield, ShoppingBag, Sprout, Truck, Users, Wallet,
} from 'lucide-react';
import { jsonLd } from '@/lib/json-ld';
import { generateBreadcrumbSchema, generateCollectionPageSchema, generateItemListSchema } from '@/lib/seo';
import FounderActionButton from '@/components/auth/FounderActionButton';
import IntentLink from '@/components/IntentLink';
import StartupsHeroSearch from '@/components/startups/StartupsHeroSearch';
import LegacyStartupsQueryRedirect from '@/components/startups/LegacyStartupsQueryRedirect';
import { getStartupsHub, type HubStartup } from '@/lib/startups/hub';
import { roundLabel, usdLabel } from '@/lib/funding/format';
import { roundMoneyLabel } from '@/lib/funding/insights';

// Admin and founder edits refresh this page on demand (lib/revalidate.ts); the timer is a fallback.
export const revalidate = 300;

const SITE = 'https://udyaibase.com';
const PAGE_URL = `${SITE}/startups`;

/** Rounded down so the "+" stays true (816 → "810+"). */
function countLabel(n: number): string {
  if (n >= 100) return `${Math.floor(n / 10) * 10}+`;
  return n > 0 ? String(n) : '';
}

export async function generateMetadata(): Promise<Metadata> {
  const { total } = await getStartupsHub();
  const n = countLabel(total);
  return {
    title: `AI Startup Directory: ${n ? `${n} ` : ''}Indian and Global AI Startups`,
    description: `Discover ${n ? `${n} ` : ''}AI startups by sector, funding stage and city. See who founded each one, what it has raised, recent funding rounds and who is hiring now.`,
    alternates: { canonical: PAGE_URL },
    openGraph: { title: 'AI Startup Directory', url: PAGE_URL, type: 'website', images: [{ url: '/og-image.webp', width: 2250, height: 1181 }] },
  };
}

/** What a founder gets by listing a startup. Every line is something the site does today. */
const SUBMIT_POINTS = [
  'A profile page with your founders, funding rounds, team size and what you build',
  'Found by sector, stage, city and plain-language search, not just by name',
  'Verify ownership for the Verified badge, then post jobs on AI Jobs',
  'See profile views and website clicks in your founder dashboard',
];

const SECTION_TITLE = 'font-sora font-bold text-lg text-navy dark:text-white';
const SEE_ALL = 'inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-sm font-semibold text-brand font-jakarta hover:underline';

/** An icon for a sector name; a folder when nothing fits. */
const SECTOR_ICONS: [RegExp, typeof Folder][] = [
  [/fin|bank|pay|insur/i, Wallet],
  [/health|bio|med|pharma/i, HeartPulse],
  [/edu|ed ?tech|learn/i, GraduationCap],
  [/agri|farm|food/i, Sprout],
  [/logist|mobility|transport|supply/i, Truck],
  [/hr|people|talent|recruit/i, Users],
  [/robot/i, Bot],
  [/deep|semicon|hardware|quantum/i, Cpu],
  [/retail|commerce|d2c|consumer/i, ShoppingBag],
  [/clean|climate|energy|green/i, Leaf],
  [/social|impact|nonprofit/i, HandHeart],
  [/secur|cyber/i, Shield],
  [/infra|mlops|cloud|data/i, Server],
  [/dev|code/i, Code],
  [/mar|ad ?tech|media/i, Megaphone],
  [/legal|law/i, Scale],
  [/saas|enterprise|b2b/i, Building2],
];
const sectorIcon = (name: string) => SECTOR_ICONS.find(([re]) => re.test(name))?.[1] ?? Folder;

const allHref = (params: Record<string, string>) => `/startups/all?${new URLSearchParams(params)}`;
const raisedLabel = (s: HubStartup) => usdLabel(s.totalUsd * 100);
const cityOf = (s: HubStartup) => s.city?.split(',')[0].trim() || null;
/** "17 Sep": three-letter months on every browser (some write "Sept"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}`;
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function Logo({ s, size, round = false }: { s: HubStartup; size: number; round?: boolean }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-gray-100 dark:border-gray-700/50 bg-white dark:bg-gray-800 ${round ? 'rounded-full' : size >= 48 ? 'rounded-xl' : 'rounded-lg'}`}
    >
      {s.logoUrl ? (
        <NextImage src={s.logoUrl} alt="" width={size} height={size} sizes={`${size}px`} className="h-full w-full object-cover" />
      ) : (
        <span className={`font-sora font-bold text-gray-500 dark:text-gray-400 ${size >= 48 ? 'text-lg' : size <= 24 ? 'text-[10px]' : 'text-sm'}`}>{s.name.charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}

function Verified({ s }: { s: HubStartup }) {
  return s.isVerified ? <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-brand" aria-label="Verified" /> : null;
}

/** One plain line per stage, so a reader new to funding terms can follow the list. */
const STAGE_HINTS: Record<string, string> = {
  IDEA: 'No funding yet',
  PRE_SEED: 'Angel money',
  SEED: 'First round',
  PRE_SERIES_A: 'Bridge round',
  SERIES_A: 'Growth round',
  PRE_SERIES_B: 'Bridge round',
  SERIES_B: 'Scaling up',
  SERIES_C: 'Late stage',
  GROWTH: 'Late stage',
  PUBLIC: 'Listed',
  BOOTSTRAPPED: 'Self funded',
};

type CountRow = { label: string; hint?: string; count: number; href: string };

const pct = (n: number, of: number) => (of > 0 ? `${Math.round((n / of) * 100)}%` : '');
const CARD = 'flex h-full flex-col rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-5 sm:p-7';
const CARD_TITLE = 'font-sora text-base font-bold text-navy dark:text-white';
const CARD_LINK = 'inline-flex shrink-0 items-center gap-1 text-sm font-medium text-brand font-jakarta hover:underline';

/** Mixes two hex colours: t = 0 gives a, t = 1 gives b. */
function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

function CardHead({ id, title, subtitle, link }: { id: string; title: string; subtitle: string; link: { href: string; label: string } }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 id={id} className={CARD_TITLE}>{title}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 font-jakarta">{subtitle}</p>
      </div>
      <Link href={link.href} className={CARD_LINK}>{link.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>
    </div>
  );
}

/** Cities ranked, each with a bar against the biggest; the top city's bar in the brand colour. */
function CityCard({ rows, base, more }: { rows: CountRow[]; base: number; more: number }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <section aria-labelledby="startups-cities" className={CARD}>
      <CardHead
        id="startups-cities"
        title="By city"
        subtitle={`${base} ${base === 1 ? 'startup' : 'startups'} across ${rows.length + more} ${rows.length + more === 1 ? 'city' : 'cities'}`}
        link={{ href: '/startups/all', label: 'All cities' }}
      />
      <ol className="mt-5 sm:mt-6 flex-1">
        {rows.map((r, i) => (
          <li key={r.label}>
            <Link href={r.href} className="group grid grid-cols-[1.25rem_minmax(0,6.5rem)_minmax(0,1fr)_3.75rem] sm:grid-cols-[2rem_8rem_minmax(0,1fr)_4.5rem] items-center gap-3 py-2.5">
              <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500 font-jakarta">{i + 1}</span>
              <span className="truncate text-sm text-navy dark:text-white font-jakarta group-hover:text-brand">{r.label}</span>
              <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                <span
                  className={`block h-full rounded-full ${i === 0 ? 'bg-brand' : 'bg-gray-300 dark:bg-gray-600'}`}
                  style={{ width: `${Math.max(6, Math.round((r.count / max) * 100))}%` }}
                />
              </span>
              <span className="text-right font-jakarta tabular-nums">
                <span className="text-sm font-semibold text-navy dark:text-white">{r.count}</span>
                <span className="ml-1.5 text-xs text-gray-400 dark:text-gray-500">{pct(r.count, base)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
      {more > 0 && (
        <p className="mt-3 border-t border-gray-100 dark:border-gray-800 pt-4 text-sm text-gray-500 dark:text-gray-400 font-jakarta">
          +{more} more {more === 1 ? 'city' : 'cities'}
        </p>
      )}
    </section>
  );
}

/** Funding rounds as one segmented bar (light to dark as startups get further), a legend under it, bootstrapped apart. */
function StageCard({ ladder, off, total }: { ladder: CountRow[]; off: CountRow[]; total: number }) {
  const raised = ladder.filter((r) => r.label !== 'Idea').reduce((n, r) => n + r.count, 0);
  const shade = (i: number) => {
    const t = ladder.length > 1 ? i / (ladder.length - 1) : 1;
    return { '--sw': mix('#E5E7EB', '#111827', t), '--sw-dark': mix('#3F3F46', '#FAFAFA', t) } as React.CSSProperties;
  };
  const Row = ({ r, swatch }: { r: CountRow; swatch: React.ReactNode }) => (
    <Link href={r.href} className="group flex items-start gap-3 py-2">
      {swatch}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-navy dark:text-white font-jakarta group-hover:text-brand">{r.label}</span>
        {r.hint && <span className="block truncate text-xs text-gray-500 dark:text-gray-400 font-jakarta">{r.hint}</span>}
      </span>
      <span className="shrink-0 font-jakarta tabular-nums">
        <span className="text-sm font-semibold text-navy dark:text-white">{r.count}</span>
        <span className="ml-1.5 text-xs text-gray-400 dark:text-gray-500">{pct(r.count, total)}</span>
      </span>
    </Link>
  );
  return (
    <section aria-labelledby="startups-stages" className={CARD}>
      <CardHead
        id="startups-stages"
        title="By funding stage"
        subtitle={`${raised} of ${total} startups have raised funding`}
        link={{ href: '/startups/all', label: 'All stages' }}
      />
      {ladder.length > 0 && (
        <div aria-hidden className="mt-5 sm:mt-6 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {ladder.map((r, i) => (
            <span key={r.label} style={{ ...shade(i), flexGrow: r.count }} className="block min-w-[4px] bg-[var(--sw)] dark:bg-[var(--sw-dark)]" />
          ))}
        </div>
      )}
      <ul className="mt-4 grid flex-1 content-start gap-x-8 sm:grid-cols-2">
        {ladder.map((r, i) => (
          <li key={r.label}>
            <Row r={r} swatch={<span aria-hidden style={shade(i)} className="mt-1 h-2.5 w-2.5 shrink-0 rounded-[3px] bg-[var(--sw)] dark:bg-[var(--sw-dark)]" />} />
          </li>
        ))}
      </ul>
      {off.length > 0 && (
        <ul className="mt-3 grid gap-x-8 border-t border-gray-100 dark:border-gray-800 pt-3 sm:grid-cols-2">
          {off.map((r) => (
            <li key={r.label}>
              <Row r={r} swatch={<span aria-hidden className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-dashed border-gray-400 dark:border-gray-500" />} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function StartupsHubPage() {
  const hub = await getStartupsHub();
  const { total } = hub;
  // Sectors without a card of their own, as a compact list under the cards.
  // Sectors as a ranked list (largest first), the rest as chips under it.
  const RANKED = 10;
  const ranked = hub.sectorList.slice(0, RANKED);
  const moreSectors = hub.sectorList.slice(RANKED);
  const MOBILE_RANKED = 6;
  const mobileOnlyChips = ranked.slice(MOBILE_RANKED);
  const maxSector = Math.max(1, ...ranked.map((x) => x.count));
  const topBySector = new Map(hub.sectors.map((x) => [x.name, x.top]));
  // Cities and stages as rows for the two matching cards. Stages run idea to later rounds; bootstrapped goes last.
  const stageRows: (CountRow & { off: boolean })[] = hub.stages.map((x) => ({
    label: roundLabel(x.name),
    hint: STAGE_HINTS[x.name],
    count: x.count,
    href: allHref({ stage: x.name }),
    off: x.name === 'BOOTSTRAPPED',
  }));
  const cityRows: CountRow[] = hub.cities.slice(0, 6).map((c) => ({ label: c.name.split(',')[0], count: c.count, href: allHref({ city: c.name }) }));

  // Beside the search: the latest rounds, or the newest startups when no round is recent.
  type HeroRow = { s: HubStartup; sub: string; amount: string | null; date: string | null; href: string };
  const heroRow: { label: string; rows: HeroRow[]; more: { href: string; label: string } } = hub.rounds.length
    ? {
        label: 'Latest funding rounds',
        rows: hub.rounds.slice(0, 4).map((r) => ({
          s: r.startup,
          sub: roundLabel(r.roundType) || '',
          amount: roundMoneyLabel(r).split(' (')[0] || null,
          date: shortDate(new Date(r.announcedAt)),
          href: r.slug ? `/funding/${r.slug}` : `/startups/${r.startup.slug}`,
        })),
        more: { href: '/funding', label: 'All funding rounds' },
      }
    : {
        label: 'Newly added',
        rows: hub.newest.slice(0, 4).map((x) => ({ s: x, sub: [cityOf(x), x.category].filter(Boolean).join(' · '), amount: raisedLabel(x) || null, date: null, href: `/startups/${x.slug}` })),
        more: { href: '/startups/all', label: 'All startups' },
      };

  const listed = [...new Map([...hub.sectors.flatMap((x) => x.top), ...hub.newest].map((s) => [s.slug, s])).values()].slice(0, 30);
  const collectionSchema = generateCollectionPageSchema({
    name: 'AI Startup Directory',
    description: 'AI startups by sector, funding stage and city, with founders, funding rounds and open jobs.',
    url: PAGE_URL,
  });
  const itemListSchema = listed.length
    ? generateItemListSchema({
        name: 'AI Startups',
        description: 'AI startups listed on Udyaibase.',
        url: PAGE_URL,
        items: listed.map((s, i) => ({ position: i + 1, name: s.name, url: `${PAGE_URL}/${s.slug}`, description: s.tagline || undefined })),
      })
    : null;
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: SITE },
    { name: 'AI Startups', url: PAGE_URL },
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-0 sm:py-8 sm:pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />
      {itemListSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemListSchema) }} />}
      <LegacyStartupsQueryRedirect />

      {/* Hero: plain page, search on the left with the headline numbers under it, the latest rounds on the right */}
      <header className="grid gap-10 pt-2 sm:pt-6 lg:grid-cols-[minmax(0,8fr)_minmax(0,7fr)] lg:gap-16">
        <div className="min-w-0">
          <nav aria-label="Breadcrumb" className="text-[13px] sm:text-sm font-jakarta">
            <Link href="/startups" className="text-brand hover:underline">AI Startups</Link>
            <span aria-hidden className="mx-2 text-gray-300 dark:text-gray-600">/</span>
            <span className="text-gray-500 dark:text-gray-400">Directory</span>
          </nav>
          <h1 className="mt-3 sm:mt-4 [text-wrap:balance] font-sora font-bold text-[26px] sm:text-4xl lg:text-[44px] leading-[1.12] sm:leading-[1.08] tracking-[-0.025em] text-navy dark:text-white">
            Every AI startup in India, and who funds them.
          </h1>
          <p className="mt-3 sm:mt-4 max-w-xl text-[15px] sm:text-base leading-relaxed text-gray-600 dark:text-gray-400 font-jakarta">
            Founders, funding rounds, team size and open roles. Filter by sector, stage and city.
          </p>
          <StartupsHeroSearch sectors={hub.sectorList.map((x) => x.name)} tone="plain" />
          <dl className="mt-8 sm:mt-12 grid grid-cols-3 border-t border-gray-200 dark:border-gray-800 pt-5 sm:pt-6">
            {[
              { label: 'Startups', value: countLabel(total) || '0' },
              { label: 'Sectors', value: String(hub.sectorCount) },
              { label: 'Cities', value: String(hub.cityCount) },
            ].map((x) => (
              <div key={x.label}>
                <dt className="text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">{x.label}</dt>
                <dd className="mt-0.5 font-sora text-xl sm:text-2xl font-semibold tabular-nums text-navy dark:text-white">{x.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {heroRow.rows.length > 0 && (
          <aside aria-labelledby="startups-latest" className="min-w-0 lg:pt-1">
            <div className="flex items-baseline justify-between gap-3 border-b-2 border-navy dark:border-white pb-3">
              <h2 id="startups-latest" className="font-jakarta text-[15px] font-bold text-navy dark:text-white">{heroRow.label}</h2>
              <span className="text-xs text-gray-500 dark:text-gray-400 font-jakarta">Updated {(() => { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; })()}</span>
            </div>
            <ul className="divide-y divide-gray-200 dark:divide-gray-800 border-b border-gray-200 dark:border-gray-800">
              {heroRow.rows.map((r) => (
                <li key={r.s.slug}>
                  <IntentLink href={r.href} className="group flex items-center gap-3 py-3.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-[#18181b]">
                      {r.s.logoUrl ? (
                        <NextImage src={r.s.logoUrl} alt="" width={36} height={36} sizes="36px" className="h-full w-full object-cover" />
                      ) : (
                        <span className="text-[13px] font-semibold text-gray-700 dark:text-gray-200 font-jakarta">{r.s.name.charAt(0).toUpperCase()}</span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium leading-snug text-navy dark:text-white font-jakarta group-hover:text-brand">{r.s.name}</span>
                      <span className="block truncate text-xs leading-snug text-gray-500 dark:text-gray-400 font-jakarta">{r.sub}</span>
                    </span>
                    {r.amount && <span className="shrink-0 text-[15px] font-bold tabular-nums text-navy dark:text-white font-jakarta">{r.amount}</span>}
                    {r.date && <span className="w-14 shrink-0 text-right text-[13px] tabular-nums text-gray-500 dark:text-gray-400 font-jakarta">{r.date}</span>}
                  </IntentLink>
                </li>
              ))}
            </ul>
            <Link href={heroRow.more.href} className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-brand font-jakarta hover:underline">
              {heroRow.more.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          </aside>
        )}
      </header>

      {/* Sectors: each one a short leaderboard of its best-funded startups */}
      {hub.sectorList.length > 0 && (
        <section aria-labelledby="startups-sectors" className="mt-10 sm:mt-14">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <h2 id="startups-sectors" className={SECTION_TITLE}>Top sectors</h2>
              <p className="mt-0.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Ranked by how many startups we list</p>
            </div>
            <Link href="/startups/all" className={SEE_ALL}>All startups <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          {ranked.length > 0 && (
            <div className="grid overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 lg:grid-cols-2 lg:divide-x divide-gray-100 dark:divide-gray-800">
              {[ranked.slice(0, Math.ceil(ranked.length / 2)), ranked.slice(Math.ceil(ranked.length / 2))].map((col, c) => (
                <div key={c} className={c === 1 && !col.length ? 'hidden' : undefined}>
                  <ol className={`divide-y divide-gray-100 dark:divide-gray-800 ${c === 1 ? 'border-t border-gray-100 dark:border-gray-800 lg:border-t-0' : ''}`}>
                    {col.map((x, i) => {
                      const rank = c * Math.ceil(ranked.length / 2) + i + 1;
                      const Icon = sectorIcon(x.name);
                      const top = topBySector.get(x.name) ?? [];
                      return (
                        <li key={x.name} className={rank > MOBILE_RANKED ? 'hidden sm:block' : undefined}>
                          <Link href={allHref({ category: x.name })} className="group flex items-center gap-3 sm:gap-4 px-3.5 py-3 sm:px-5 sm:py-3.5 transition-colors hover:bg-brand/[0.04] dark:hover:bg-gray-800/40">
                            <span className="w-5 shrink-0 text-right font-sora text-sm font-bold tabular-nums text-gray-300 dark:text-gray-600" aria-hidden>{String(rank).padStart(2, '0')}</span>
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors group-hover:bg-brand/10 group-hover:text-brand">
                              <Icon className="h-[18px] w-[18px]" aria-hidden />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-baseline justify-between gap-2">
                                <span className="font-sora text-[15px] font-bold text-navy dark:text-white line-clamp-1 group-hover:text-brand">{x.name}</span>
                                <span className="shrink-0 text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-400 font-jakarta">{x.count} {x.count === 1 ? 'startup' : 'startups'}</span>
                              </span>
                              <span aria-hidden className="mt-1.5 block h-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                                <span className="block h-full rounded-full bg-brand/70" style={{ width: `${Math.max(6, Math.round((x.count / maxSector) * 100))}%` }} />
                              </span>
                            </span>
                            {top.length > 0 && (
                              <span className="hidden sm:flex shrink-0 -space-x-2" title={top.map((t) => t.name).join(', ')}>
                                {top.map((t) => <span key={t.slug} className="rounded-full ring-2 ring-white dark:ring-gray-900"><Logo s={t} size={26} round /></span>)}
                              </span>
                            )}
                            <ArrowRight className="hidden sm:block h-4 w-4 shrink-0 text-gray-300 transition-colors group-hover:text-brand" aria-hidden />
                          </Link>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          )}
          {(moreSectors.length > 0 || mobileOnlyChips.length > 0) && (
            <div className={`${ranked.length ? 'mt-4' : ''} ${moreSectors.length ? '' : 'sm:hidden'}`}>
              {ranked.length > 0 && <p className="mb-2 text-xs font-semibold text-gray-500 dark:text-gray-400 font-jakarta">More sectors</p>}
              <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-0.5 scrollbar-hide sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0">
                {[...mobileOnlyChips.map((x) => ({ ...x, mobileOnly: true })), ...moreSectors.map((x) => ({ ...x, mobileOnly: false }))].map((x) => {
                  const Icon = sectorIcon(x.name);
                  return (
                    <li key={x.name} className={x.mobileOnly ? 'shrink-0 sm:hidden' : 'shrink-0'}>
                      <Link
                        href={allHref({ category: x.name })}
                        className="group inline-flex whitespace-nowrap items-center gap-1.5 rounded-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 py-1.5 pl-3 pr-1.5 transition-colors hover:border-gray-400 dark:hover:border-gray-600"
                      >
                        <Icon className="h-3.5 w-3.5 text-gray-400 group-hover:text-brand" aria-hidden />
                        <span className="text-sm font-medium text-navy dark:text-white font-jakarta group-hover:text-brand">{x.name}</span>
                        <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5 text-xs font-semibold tabular-nums text-gray-600 dark:text-gray-300">{x.count}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Recently funded, beside who is hiring */}
      {(hub.rounds.length > 0 || hub.hiring.length > 0) && (
        <div className={`mt-10 sm:mt-14 grid gap-10 ${hub.rounds.length && hub.hiring.length ? 'lg:grid-cols-12 lg:gap-8' : ''}`}>
          {hub.rounds.length > 0 && (
            <section aria-labelledby="startups-funded" className={hub.hiring.length ? 'lg:col-span-7' : ''}>
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <h2 id="startups-funded" className={SECTION_TITLE}>Recently funded</h2>
                  <p className="mt-0.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Rounds announced in the last 90 days</p>
                </div>
                <Link href="/funding" className={SEE_ALL}>All funding <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
              <ul className="divide-y divide-gray-100 dark:divide-gray-800 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
                {hub.rounds.map((r, i) => (
                  <li key={`${r.startup.slug}-${i}`} className={i >= 4 ? 'hidden sm:block' : undefined}>
                    <IntentLink
                      href={r.slug ? `/funding/${r.slug}` : `/startups/${r.startup.slug}`}
                      className="group flex items-center gap-3 sm:gap-4 p-3.5 sm:p-4 transition-colors hover:bg-brand/[0.04] dark:hover:bg-gray-800/40"
                    >
                      <Logo s={r.startup} size={44} />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="min-w-0 font-sora text-[15px] font-bold text-navy dark:text-white line-clamp-1 group-hover:text-brand">{r.startup.name}</span>
                          <Verified s={r.startup} />
                        </span>
                        <span className="mt-0.5 text-xs leading-snug text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">
                          {r.leadInvestors.length ? `Led by ${r.leadInvestors.slice(0, 2).join(', ')}${r.leadInvestors.length > 2 ? ' and others' : ''}` : [cityOf(r.startup), r.startup.category].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-sm font-bold text-emerald-600 dark:text-emerald-400 font-jakarta tabular-nums">{roundMoneyLabel(r).split(' (')[0]}</span>
                        <span className="block whitespace-nowrap text-xs text-gray-500 dark:text-gray-400 font-jakarta">
                          {roundLabel(r.roundType)}<span className="hidden sm:inline"> · {dateLabel(r.announcedAt).replace(/ \d{4}$/, '')}</span>
                        </span>
                      </span>
                    </IntentLink>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hub.hiring.length > 0 && (
            <section aria-labelledby="startups-hiring" className={hub.rounds.length ? 'lg:col-span-5' : ''}>
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <h2 id="startups-hiring" className={SECTION_TITLE}>Hiring now</h2>
                  <p className="mt-0.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Open roles on AI Jobs</p>
                </div>
                <Link href="/jobs" className={SEE_ALL}>All jobs <ArrowRight className="h-4 w-4" aria-hidden /></Link>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
                {hub.hiring.map((h, i) => (
                  <li key={h.startup.slug} className={i >= 3 ? 'hidden sm:block' : undefined}>
                    <Link
                      href={`/jobs/company/${h.employerSlug}`}
                      className="group flex items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3.5 transition-colors hover:border-gray-300 dark:hover:border-gray-700"
                    >
                      <Logo s={h.startup} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="font-sora text-[15px] font-bold text-navy dark:text-white line-clamp-1 group-hover:text-brand">{h.startup.name}</span>
                          <Verified s={h.startup} />
                        </span>
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-jakarta line-clamp-1">{[cityOf(h.startup), h.startup.category].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-900/20 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-jakarta">
                        <Briefcase className="h-3.5 w-3.5" aria-hidden />
                        {h.openJobs} {h.openJobs === 1 ? 'role' : 'roles'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* By city and by stage: two matching cards, same rows and the same height. Each row opens the full list filtered. */}
      {(cityRows.length > 0 || stageRows.length > 0) && (
        <div className="mt-10 sm:mt-14 grid items-stretch gap-5 lg:grid-cols-2">
          {cityRows.length > 0 && <CityCard rows={cityRows} base={hub.withCity || total} more={Math.max(0, hub.cityCount - cityRows.length)} />}
          {stageRows.length > 0 && <StageCard ladder={stageRows.filter((r) => !r.off)} off={stageRows.filter((r) => r.off)} total={total} />}
        </div>
      )}

      {/* Stories about listed startups */}
      {hub.stories.length > 0 && (
        <section aria-labelledby="startups-stories" className="mt-10 sm:mt-14">
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 id="startups-stories" className={SECTION_TITLE}>In the news</h2>
            <Link href="/stories" className={SEE_ALL}>All stories <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {hub.stories.map((st) => (
              <li key={st.href} className="w-[72%] shrink-0 snap-start sm:w-auto">
                <Link
                  href={st.href}
                  className="group flex h-full flex-col rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-[border-color,box-shadow] duration-150 hover:border-gray-300 hover:shadow-md dark:hover:border-gray-700 dark:hover:shadow-none"
                >
                  <span className="flex items-center gap-2">
                    <Logo s={st.startup} size={24} />
                    <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 font-jakarta line-clamp-1">{st.startup.name}</span>
                  </span>
                  <h3 className="mt-3 flex-1 font-sora text-[15px] font-bold leading-snug text-navy dark:text-white line-clamp-3 group-hover:text-brand">{st.title}</h3>
                  <span className="mt-3 text-xs text-gray-400 font-jakarta">{dateLabel(st.publishedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Newly added */}
      {hub.newest.length > 0 && (
        <section aria-labelledby="startups-new" className="mt-10 sm:mt-14">
          <div className="mb-4 flex items-end justify-between gap-3">
            <h2 id="startups-new" className={SECTION_TITLE}>Newly added</h2>
            <Link href={allHref({ sort: 'newest' })} className={SEE_ALL}>See all new <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
            {hub.newest.map((s) => {
              const raised = raisedLabel(s);
              return (
                <li key={s.slug} className="w-[82%] shrink-0 snap-start sm:w-auto">
                  <IntentLink
                    href={`/startups/${s.slug}`}
                    className="group flex h-full items-start gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-[border-color,box-shadow] duration-150 hover:border-gray-300 hover:shadow-md dark:hover:border-gray-700 dark:hover:shadow-none"
                  >
                    <Logo s={s} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <h3 className="font-sora text-[15px] font-bold text-navy dark:text-white line-clamp-1 group-hover:text-brand">{s.name}</h3>
                        <Verified s={s} />
                      </div>
                      {s.tagline && <p className="mt-0.5 text-sm leading-snug text-gray-600 dark:text-gray-400 font-jakarta line-clamp-2">{s.tagline}</p>}
                      <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400 font-jakarta">
                        {[cityOf(s), s.category, roundLabel(s.stage)].filter(Boolean).join(' · ')}
                        {raised && <span className="font-semibold text-emerald-600 dark:text-emerald-400">Raised {raised}</span>}
                      </span>
                    </div>
                  </IntentLink>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* To the full list */}
      <section aria-labelledby="startups-all" className="mt-10 sm:mt-12 flex flex-col items-start justify-between gap-4 rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 id="startups-all" className={SECTION_TITLE}>Looking for something specific?</h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400 font-jakarta">Search every startup in plain words and filter by sector, stage, city, team size and funding.</p>
        </div>
        <Link href="/startups/all" className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-brand px-5 text-sm font-semibold text-white font-jakarta transition-opacity hover:opacity-90">
          Browse all {total} startups <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>

      {/* For founders: the last thing on the page, just above the footer */}
      <section aria-labelledby="startups-submit" className="mt-10 sm:mt-16 overflow-hidden rounded-xl sm:rounded-2xl bg-navy dark:bg-gray-900 dark:border dark:border-gray-800 text-white">
        <div className="grid gap-4 p-5 sm:gap-8 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-7">
            <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-white/60 font-jakarta">For founders</p>
            <h2 id="startups-submit" className="mt-1.5 sm:mt-2 font-sora text-lg sm:text-3xl font-bold leading-snug sm:leading-tight">
              Building an AI startup? Get it in front of people looking for one.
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
            <p className="text-sm leading-relaxed text-white/70 font-jakarta sm:hidden">
              Free to list. Get a profile page, the Verified badge, job posts and your own stats. Reviewed in 2 to 3 business days.
            </p>
            <div className="hidden sm:block">
              <p className="font-sora text-lg font-bold">List it free</p>
              <p className="mt-1 text-sm text-white/70 font-jakarta">
                Add your startup in five short steps. Our team reviews new startups, usually within 2 to 3 business days.
              </p>
            </div>
            <FounderActionButton
              href="/founder/startups/new"
              className="mt-4 sm:mt-5 inline-flex min-h-[44px] sm:min-h-[48px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-lg bg-brand px-6 text-sm font-semibold text-white font-jakarta transition-opacity hover:opacity-90"
            >
              Submit your startup <ArrowRight className="h-4 w-4" aria-hidden />
            </FounderActionButton>
          </div>
        </div>
      </section>
    </div>
  );
}
