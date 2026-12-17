import { CompanyMark } from '@/components/ui/DefaultMarks';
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

// One size scale for the page: page title 44, section titles 22, card titles 18, item titles 15, small text 13.
const SECTION_TITLE = 'font-sora font-extrabold text-[19px] sm:text-[22px] leading-tight tracking-[-0.02em] text-navy dark:text-white';
const SEE_ALL = 'inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 text-sm font-bold text-brand font-jakarta hover:underline';

/** Soft tile colours for the sector icons: a pale tint in light mode, a faint one in dark mode. */
const TONES = {
  blue: 'bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-300',
  red: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300',
  indigo: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300',
  green: 'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  teal: 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300',
  rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
} as const;
type Tone = keyof typeof TONES;

/** An icon and a tile colour for a sector name; a grey folder when nothing fits. */
const SECTOR_ICONS: [RegExp, typeof Folder, Tone][] = [
  [/fin|bank|pay|insur/i, Wallet, 'blue'],
  [/health|bio|med|pharma/i, HeartPulse, 'red'],
  [/edu|ed ?tech|learn/i, GraduationCap, 'indigo'],
  [/agri|farm|food/i, Sprout, 'green'],
  [/logist|mobility|transport|supply/i, Truck, 'amber'],
  [/hr|people|talent|recruit/i, Users, 'violet'],
  [/robot/i, Bot, 'sky'],
  [/deep|semicon|hardware|quantum/i, Cpu, 'gray'],
  [/retail|commerce|d2c|consumer/i, ShoppingBag, 'amber'],
  [/clean|climate|energy|green/i, Leaf, 'teal'],
  [/social|impact|nonprofit/i, HandHeart, 'rose'],
  [/secur|cyber/i, Shield, 'gray'],
  [/infra|mlops|cloud|data/i, Server, 'sky'],
  [/dev|code/i, Code, 'indigo'],
  [/mar|ad ?tech|media/i, Megaphone, 'rose'],
  [/legal|law/i, Scale, 'gray'],
  [/saas|enterprise|b2b/i, Building2, 'blue'],
];
const sectorIcon = (name: string) => SECTOR_ICONS.find(([re]) => re.test(name))?.[1] ?? Folder;
const sectorTone = (name: string) => TONES[SECTOR_ICONS.find(([re]) => re.test(name))?.[2] ?? 'gray'];

/** The small pill for a round type: early rounds amber, Series A violet, later rounds green. */
function stageTone(roundType: string): string {
  if (/SERIES_A/.test(roundType)) return TONES.violet;
  if (/SERIES_[B-Z]|GROWTH|PUBLIC/.test(roundType)) return TONES.green;
  if (/SEED|ANGEL/.test(roundType)) return TONES.amber;
  return TONES.gray;
}

const allHref = (params: Record<string, string>) => `/startups/all?${new URLSearchParams(params)}`;
const raisedLabel = (s: HubStartup) => usdLabel(s.totalUsd * 100);
const cityOf = (s: HubStartup) => s.city?.split(',')[0].trim() || null;
/** "17 Sep": three-letter months on every browser (some write "Sept"). */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]}`;
const dateLabel = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function Logo({ s, size }: { s: HubStartup; size: number }) {
  return (
    <span
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center overflow-hidden border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 ${size >= 40 ? 'rounded-[10px]' : 'rounded-lg'}`}
    >
      {s.logoUrl ? (
        <NextImage src={s.logoUrl} alt="" width={size} height={size} sizes={`${size}px`} className="h-full w-full object-cover" />
      ) : (
        <span className={`font-sora font-bold text-gray-500 dark:text-gray-400 ${size >= 48 ? 'text-lg' : size <= 24 ? 'text-[10px]' : 'text-sm'}`}><CompanyMark /></span>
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
const CARD = 'flex h-full flex-col rounded-[20px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 p-5 sm:p-7';
const CARD_TITLE = 'font-sora text-[17px] sm:text-lg font-extrabold leading-tight tracking-[-0.01em] text-navy dark:text-white';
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
        <p className="mt-1 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">{subtitle}</p>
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
  // Sectors as a grid: the biggest one as a tall dark card, the next seven as small cards, then a link to all.
  const [topSector, ...restSectors] = hub.sectorList;
  const gridSectors = restSectors.slice(0, 7);
  // Cities and stages as rows for the two matching cards. Stages run idea to later rounds; bootstrapped goes last.
  const stageRows: (CountRow & { off: boolean })[] = hub.stages.map((x) => ({
    label: roundLabel(x.name),
    hint: STAGE_HINTS[x.name],
    count: x.count,
    href: allHref({ stage: x.name }),
    off: x.name === 'BOOTSTRAPPED',
  }));
  const cityRows: CountRow[] = hub.cities.slice(0, 6).map((c) => ({ label: c.name.split(',')[0], count: c.count, href: allHref({ city: c.name }) }));

  const openRoles = hub.hiring.reduce((n, h) => n + h.openJobs, 0);

  // Beside the search: the latest rounds, or the newest startups when no round is recent.
  type HeroRow = { s: HubStartup; sub: string; pill: string | null; amount: string | null; date: string | null; href: string };
  const heroRow: { label: string; rows: HeroRow[]; more: { href: string; label: string } } = hub.rounds.length
    ? {
        label: 'Latest funding rounds',
        rows: hub.rounds.slice(0, 4).map((r) => ({
          s: r.startup,
          sub: roundLabel(r.roundType) || '',
          pill: stageTone(r.roundType),
          amount: roundMoneyLabel(r).split(' (')[0] || null,
          date: shortDate(new Date(r.announcedAt)),
          href: r.slug ? `/funding/${r.slug}` : `/startups/${r.startup.slug}`,
        })),
        more: { href: '/funding', label: 'All funding rounds' },
      }
    : {
        label: 'Newly added',
        rows: hub.newest.slice(0, 4).map((x) => ({ s: x, sub: [cityOf(x), x.category].filter(Boolean).join(' · '), pill: null, amount: raisedLabel(x) || null, date: null, href: `/startups/${x.slug}` })),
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
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />
      {itemListSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemListSchema) }} />}
      <LegacyStartupsQueryRedirect />

      {/* Hero: a white band across the page. Search on the left; the headline numbers and the latest rounds on the right. */}
      <header className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900/40">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-12 lg:px-8">
          <div className="flex min-w-0 flex-col">
            <nav aria-label="Breadcrumb" className="flex gap-2 text-[13px] font-jakarta text-gray-500 dark:text-gray-400">
              <Link href="/startups" className="font-medium text-brand hover:underline">AI Startups</Link>
              <span aria-hidden>/</span>
              <span>Directory</span>
            </nav>
            <h1 className="mt-4 sm:mt-6 [text-wrap:balance] font-sora font-extrabold text-[28px] sm:text-4xl lg:text-[44px] leading-[1.1] lg:leading-[1.08] tracking-[-0.03em] text-navy dark:text-white">
              Every AI startup in India, <br className="hidden lg:block" />and who funds them.
            </h1>
            <p className="mt-4 sm:mt-6 max-w-[560px] text-[15px] sm:text-[17px] leading-[1.55] text-gray-600 dark:text-gray-300 font-jakarta">
              Founders, funding rounds, team size and open roles. Filter by sector, stage and city.
            </p>
            <StartupsHeroSearch sectors={hub.sectorList.map((x) => x.name)} tone="plain" />
          </div>

          <aside aria-labelledby="startups-latest" className="flex min-w-0 flex-col gap-4">
            <dl className="grid grid-cols-3 gap-2.5">
              {[
                { label: 'Startups', value: countLabel(total) || '0' },
                { label: 'Sectors', value: String(hub.sectorCount) },
                { label: 'Cities', value: String(hub.cityCount) },
              ].map((x) => (
                <div key={x.label} className="flex flex-col-reverse gap-1 rounded-2xl bg-gray-50 p-3.5 dark:bg-gray-800/60 sm:p-4">
                  <dt className="text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">{x.label}</dt>
                  <dd className="font-sora text-[22px] sm:text-[26px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-navy dark:text-white">{x.value}</dd>
                </div>
              ))}
            </dl>

            {heroRow.rows.length > 0 && (
              <div className="flex flex-1 flex-col gap-1.5 rounded-[20px] border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-5">
                <div className="flex items-center justify-between gap-3 pb-2">
                  <h2 id="startups-latest" className="flex items-center gap-2 font-jakarta text-[15px] font-extrabold text-navy dark:text-white">
                    <span aria-hidden className="h-2 w-2 rounded-full bg-emerald-500" />{heroRow.label}
                  </h2>
                  <span className="hidden shrink-0 text-xs text-gray-500 dark:text-gray-400 font-jakarta min-[420px]:inline">Updated {(() => { const d = new Date(); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; })()}</span>
                </div>
                <ul className="flex flex-col gap-0.5">
                  {heroRow.rows.map((r) => (
                    <li key={r.s.slug}>
                      <IntentLink href={r.href} className="group flex items-center gap-3 rounded-[14px] p-2.5 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-gray-800/60 sm:p-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-gray-200 bg-white text-base text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                          {r.s.logoUrl ? (
                            <NextImage src={r.s.logoUrl} alt="" width={40} height={40} sizes="40px" className="h-full w-full object-cover" />
                          ) : (
                            <CompanyMark />
                          )}
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col items-start gap-1">
                          <span className="max-w-full truncate text-[15px] font-bold leading-tight text-navy dark:text-white font-jakarta">{r.s.name}</span>
                          {r.pill && r.sub
                            ? <span className={`rounded-full px-2 py-[3px] text-[11px] font-bold leading-none font-jakarta ${r.pill}`}>{r.sub}</span>
                            : <span className="max-w-full truncate text-xs text-gray-500 dark:text-gray-400 font-jakarta">{r.sub}</span>}
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          {r.amount && <span className="text-base font-extrabold leading-tight tabular-nums text-navy dark:text-white font-jakarta">{r.amount}</span>}
                          {r.date && <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400 font-jakarta">{r.date}</span>}
                        </span>
                      </IntentLink>
                    </li>
                  ))}
                </ul>
                <Link href={heroRow.more.href} className="mt-auto inline-flex min-h-[44px] items-center gap-1.5 self-start pt-2 text-sm font-bold text-brand font-jakarta hover:underline sm:min-h-0 sm:pt-2.5">
                  {heroRow.more.label} <ArrowRight className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            )}
          </aside>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pb-6 sm:px-6 sm:pb-10 lg:px-8">
      {/* Sectors: the biggest as a tall dark card, the next ones as small cards, then a link to the full list */}
      {topSector && (
        <section aria-labelledby="startups-sectors" className="pt-8 sm:pt-12">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 sm:mb-5">
            <div>
              <h2 id="startups-sectors" className={SECTION_TITLE}>Browse by sector</h2>
              <p className="mt-1 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">
                {hub.sectorCount} {hub.sectorCount === 1 ? 'sector' : 'sectors'}, ranked by how many startups we list
              </p>
            </div>
            <Link href="/startups/all" className={SEE_ALL}>All startups <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
            {(() => {
              const Icon = sectorIcon(topSector.name);
              return (
                <li className="sm:col-span-2 lg:col-span-1 lg:row-span-3">
                  <Link href={allHref({ category: topSector.name })} className="group flex h-full flex-col gap-5 rounded-[18px] bg-[#0B0F19] p-5 text-white transition-colors hover:bg-[#141a29] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:border dark:border-gray-700 dark:bg-gray-900 dark:hover:bg-gray-800 lg:gap-7">
                    <span className="flex items-center justify-between">
                      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10"><Icon className="h-[22px] w-[22px]" aria-hidden /></span>
                      <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-red-200 font-jakarta">#1 sector</span>
                    </span>
                    <span className="mt-auto flex flex-col gap-1.5">
                      <span className="font-sora text-[22px] sm:text-2xl font-extrabold leading-tight tracking-[-0.02em]">{topSector.name}</span>
                      <span className="text-sm text-gray-300 font-jakarta">{topSector.count} {topSector.count === 1 ? 'startup' : 'startups'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-sm font-bold font-jakarta">
                      Explore {topSector.name} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })()}
            {gridSectors.map((x, i) => {
              const Icon = sectorIcon(x.name);
              return (
                <li key={x.name} className={i >= 5 ? 'hidden sm:block' : undefined}>
                  <Link href={allHref({ category: x.name })} className="group flex h-full items-center gap-3.5 rounded-[18px] border border-gray-200 bg-white p-4 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-600 sm:p-[18px]">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${sectorTone(x.name)}`}><Icon className="h-5 w-5" aria-hidden /></span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[15px] font-bold text-navy dark:text-white font-jakarta">{x.name}</span>
                      <span className="text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">{x.count} {x.count === 1 ? 'startup' : 'startups'}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
            <li className="sm:col-span-2">
              <Link href="/startups/all" className="group flex h-full items-center justify-between gap-3.5 rounded-[18px] border-[1.5px] border-dashed border-gray-300 p-4 transition-colors hover:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:hover:border-gray-500 sm:p-[18px]">
                <span className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-bold text-navy dark:text-white font-jakarta">All {hub.sectorCount} sectors</span>
                  <span className="text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">See the full list</span>
                </span>
                <ArrowRight className="h-5 w-5 shrink-0 text-brand transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
              </Link>
            </li>
          </ul>
        </section>
      )}

      {/* Who is hiring: one card per company with its newest open roles. The latest funding rounds are in the hero
          card, so they are not listed a second time here. */}
      {hub.hiring.length > 0 && (
        <section aria-labelledby="startups-hiring" className="mt-10 sm:mt-14">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 sm:mb-5">
            <div>
              <h2 id="startups-hiring" className={`${SECTION_TITLE} flex items-center gap-2.5`}>
                Hiring now
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold tracking-normal text-emerald-700 font-jakarta dark:bg-emerald-500/10 dark:text-emerald-300">
                  <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  {openRoles} open {openRoles === 1 ? 'role' : 'roles'}
                </span>
              </h2>
              <p className="mt-1 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">AI startups with open roles on AI Jobs right now</p>
            </div>
            <Link href="/jobs" className={SEE_ALL}>All jobs <ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <ul className="-mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
            {hub.hiring.map((h) => {
              const more = h.openJobs - h.titles.length;
              return (
                <li key={h.startup.slug} className="w-[84%] shrink-0 snap-start sm:w-auto">
                  <Link
                    href={`/jobs/company/${h.employerSlug}`}
                    className="group flex h-full flex-col rounded-[18px] border border-gray-200 bg-white p-4 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-800 dark:bg-gray-900 dark:hover:border-gray-600 sm:p-5"
                  >
                    <span className="flex items-center gap-3">
                      <Logo s={h.startup} size={44} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-sora text-[15px] font-bold text-navy dark:text-white">{h.startup.name}</span>
                          <Verified s={h.startup} />
                        </span>
                        <span className="block truncate text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">{[cityOf(h.startup), h.startup.category].filter(Boolean).join(' · ')}</span>
                      </span>
                    </span>
                    {h.titles.length > 0 && (
                      <ul className="mt-4 flex flex-1 flex-col gap-1.5">
                        {h.titles.map((t, i) => (
                          <li key={i} className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-[13px] font-medium text-navy font-jakarta dark:bg-gray-800/60 dark:text-gray-100">
                            <Briefcase className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
                            <span className="truncate">{t}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <span className="mt-4 flex items-center justify-between gap-3 border-t border-gray-100 pt-3 font-jakarta dark:border-gray-800">
                      <span className="text-[13px] text-gray-500 dark:text-gray-400">
                        <span className="font-bold text-navy dark:text-white">{h.openJobs}</span> open {h.openJobs === 1 ? 'role' : 'roles'}{more > 0 && h.titles.length > 0 ? ` · +${more} more` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[13px] font-bold text-brand">
                        View roles <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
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
                  className="group flex h-full flex-col rounded-[18px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-[border-color,box-shadow] duration-150 hover:border-gray-300 hover:shadow-md dark:hover:border-gray-700 dark:hover:shadow-none"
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
                    className="group flex h-full items-start gap-3 rounded-[18px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-[border-color,box-shadow] duration-150 hover:border-gray-300 hover:shadow-md dark:hover:border-gray-700 dark:hover:shadow-none"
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
                        {raised && <span className="font-semibold text-navy dark:text-white">Raised {raised}</span>}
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
      <section aria-labelledby="startups-all" className="mt-10 sm:mt-12 flex flex-col items-start justify-between gap-4 rounded-[18px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 id="startups-all" className={CARD_TITLE}>Looking for something specific?</h2>
          <p className="mt-1 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Search every startup in plain words and filter by sector, stage, city, team size and funding.</p>
        </div>
        <Link href="/startups/all" className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-bold text-white font-jakarta transition-opacity hover:opacity-90">
          Browse all {total} startups <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>

      {/* For founders: the last thing on the page, just above the footer */}
      <section aria-labelledby="startups-submit" className="mt-10 sm:mt-16 overflow-hidden rounded-[18px] sm:rounded-[20px] bg-[#0B0F19] dark:bg-gray-900 dark:border dark:border-gray-800 text-white">
        <div className="grid gap-4 p-5 sm:gap-8 sm:p-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          <div className="lg:col-span-7">
            <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-white/60 font-jakarta">For founders</p>
            <h2 id="startups-submit" className="mt-1.5 sm:mt-2 font-sora text-lg sm:text-[26px] font-extrabold leading-snug sm:leading-tight tracking-[-0.02em]">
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
              <p className="font-sora text-lg font-extrabold">List it free</p>
              <p className="mt-1 text-sm text-white/70 font-jakarta">
                Add your startup in five short steps. Our team reviews new startups, usually within 2 to 3 business days.
              </p>
            </div>
            <FounderActionButton
              href="/founder/startups/new"
              className="mt-4 sm:mt-5 inline-flex min-h-[44px] sm:min-h-[48px] w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-brand px-6 text-sm font-bold text-white font-jakarta transition-opacity hover:opacity-90"
            >
              Submit your startup <ArrowRight className="h-4 w-4" aria-hidden />
            </FounderActionButton>
          </div>
        </div>
      </section>
      </div>
    </div>
  );
}
