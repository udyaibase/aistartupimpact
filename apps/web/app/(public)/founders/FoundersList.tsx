import { buildFallback } from '@/lib/build-fallback';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ChevronRight, MapPin, Search } from 'lucide-react';
import { jsonLd } from '@/lib/json-ld';
import { generateBreadcrumbSchema } from '@/lib/seo';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import FounderVerified from '@/components/founder/FounderVerified';
import { FOUNDERS_PER_PAGE, listPublicFounders } from '@/lib/founder/public-profile';
import { founderPath } from '@/lib/founder/handle';

const SITE_URL = 'https://udyaibase.com';

type Params = { q?: string; city?: string; topic?: string; page?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

function read(sp: Record<string, string | string[] | undefined>): Required<Params> & { pageNo: number } {
  const pageNo = Math.max(1, Math.min(500, parseInt(one(sp.page), 10) || 1));
  return { q: one(sp.q).trim().slice(0, 60), city: one(sp.city).trim().slice(0, 60), topic: one(sp.topic).trim().slice(0, 40), page: String(pageNo), pageNo };
}

/** The address for a page of results, keeping the search and filters. Page 1 has no ?page. */
function hrefFor(p: { q: string; city: string; topic: string }, page: number): string {
  const qs = new URLSearchParams();
  if (p.q) qs.set('q', p.q);
  if (p.city) qs.set('city', p.city);
  if (p.topic) qs.set('topic', p.topic);
  if (page > 1) qs.set('page', String(page));
  const s = qs.toString();
  return s ? `/founders?${s}` : '/founders';
}

type Query = Record<string, string | string[] | undefined>;

/** Title, description and address for the list with these search words, filters and page. */
export function foundersMetadata(sp: Query): Metadata {
  const p = read(sp);
  const filtered = !!(p.q || p.city || p.topic);
  const title = p.pageNo > 1 ? `AI startup founders in India: page ${p.pageNo}` : 'AI startup founders in India';
  const description = 'Meet the founders building India’s AI startups: who they are, what they’re building, and the stories they’ve written. Search by name, city or area of expertise.';
  return {
    title,
    description,
    // One indexable list (and its pages). Searches and filters are for people, not for search engines.
    alternates: { canonical: `${SITE_URL}${hrefFor({ q: '', city: '', topic: '' }, p.pageNo)}` },
    robots: filtered ? { index: false, follow: true } : undefined,
    openGraph: { title: `${title} | Udyaibase`, description, type: 'website', url: `${SITE_URL}/founders` },
  };
}

/**
 * The founders list. It takes the search words, filters and page as plain values and never reads the request, so
 * the plain list (page.tsx) is built once and served from the cache; find/page.tsx shows it for a search.
 */
export default async function FoundersList({ sp }: { sp: Query }) {
  const p = read(sp);
  // During a build the database may be out of reach, or not yet have the newest tables: the page is then built
  // empty and fills in on its next refresh, like the site's other lists. (Without this, one failed read here
  // stopped the whole deployment.) At runtime an error still shows as an error, never as an empty list.
  const { founders, total, cities } = await listPublicFounders({ q: p.q, city: p.city, topic: p.topic, page: p.pageNo })
    .catch(buildFallback({ founders: [], total: 0, cities: [] }, 'founders list'));
  const pages = Math.max(1, Math.ceil(total / FOUNDERS_PER_PAGE));
  const filtered = !!(p.q || p.city || p.topic);

  const listSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'AI startup founders in India',
    numberOfItems: total,
    itemListElement: founders.map((f, i) => ({
      '@type': 'ListItem',
      position: (p.pageNo - 1) * FOUNDERS_PER_PAGE + i + 1,
      url: `${SITE_URL}${founderPath(f.handle)}`,
      name: f.name,
    })),
  };
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: SITE_URL },
    { name: 'Founders', url: `${SITE_URL}/founders` },
  ]);

  return (
    <div className="flat-cards max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 font-jakarta">
      {!filtered && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(listSchema) }} />}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />

      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-4">
        <Link href="/" className="hover:text-brand">Home</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <span className="text-gray-700 dark:text-gray-200">Founders</span>
      </nav>

      <h1 className="font-sora text-2xl sm:text-3xl font-extrabold text-navy dark:text-white">AI startup founders in India</h1>
      <p className="mt-2 max-w-2xl text-[15px] text-gray-600 dark:text-gray-400">
        The people building India’s AI startups: what they’re working on, where they are, and what they’ve written.
      </p>

      {/* A plain GET form: works without scripts, and every search has an address that can be shared. */}
      <form action="/founders" method="get" role="search" className="mt-5 flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" aria-hidden />
          <label htmlFor="founders-q" className="sr-only">Search founders by name, headline or startup</label>
          <input id="founders-q" name="q" type="search" defaultValue={p.q} placeholder="Search by name, headline or startup"
            className="h-11 w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 pl-9 pr-3 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20" />
        </div>
        <label htmlFor="founders-city" className="sr-only">City</label>
        <select id="founders-city" name="city" defaultValue={cities.find((c) => c.toLowerCase() === p.city.toLowerCase()) ?? ''}
          className="h-11 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 text-[15px] text-gray-900 dark:text-white sm:w-48">
          <option value="">All cities</option>
          {cities.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        {p.topic && <input type="hidden" name="topic" value={p.topic} />}
        <button type="submit" className="btn-brand h-11">Search</button>
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-600 dark:text-gray-400">
        <p aria-live="polite">
          {total === 0 ? 'No founders found' : `${total.toLocaleString('en-IN')} founder${total === 1 ? '' : 's'}`}
          {p.topic && <> working on <span className="font-semibold text-gray-900 dark:text-white">{p.topic}</span></>}
        </p>
        {filtered && <Link href="/founders" className="font-semibold text-brand hover:underline">Clear search</Link>}
      </div>

      {founders.length === 0 ? (
        <div className="mt-6 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-4 py-12 text-center">
          <p className="text-[15px] font-semibold text-gray-900 dark:text-white">{filtered ? 'No founders match that search' : 'No founder pages yet'}</p>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {filtered ? 'Try a shorter name, or clear the city.' : 'Founder pages appear here once a founder’s startup is approved.'}
          </p>
          <Link href="/submit-startup" className="btn-brand mt-4">Add your startup</Link>
        </div>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {founders.map((f) => (
            <li key={f.handle} className="relative flex h-full flex-col rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 hover:border-gray-400 dark:hover:border-gray-600 transition-colors">
              <div className="flex items-start gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800 font-sora text-base font-bold text-gray-500">
                  {f.avatar
                    ? <Image src={f.avatar} alt="" width={48} height={48} sizes="48px" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                    : <span aria-hidden>{f.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()}</span>}
                </span>
                <div className="min-w-0">
                  <h2 className="font-sora text-[15px] font-bold leading-snug text-navy dark:text-white">
                    {/* The whole card is the link (the stretched ::after), the name is its text. */}
                    <Link href={founderPath(f.handle)} className="after:absolute after:inset-0 after:rounded-lg hover:text-brand focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand">
                      {f.name}
                    </Link>
                    {f.emailVerified && <span className="relative z-10 ml-1.5 inline-flex align-middle"><FounderVerified name={f.name.split(/\s+/)[0]} /></span>}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1 text-[13px] text-gray-600 dark:text-gray-400">
                    <span className="truncate">{[f.role || 'Founder', f.startupName].filter(Boolean).join(' at ')}</span>
                    {f.verified && <VerifiedBadge />}
                  </p>
                </div>
              </div>
              {f.headline && <p className="mt-3 text-sm text-gray-700 dark:text-gray-300 line-clamp-2">{f.headline}</p>}
              <div className="mt-auto pt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400">
                {f.city && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" aria-hidden /> {f.city}</span>}
                {f.expertise.slice(0, 2).map((t) => <span key={t} className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5">{t}</span>)}
              </div>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-8 flex items-center justify-center gap-3 text-sm">
          {p.pageNo > 1
            ? <Link href={hrefFor(p, p.pageNo - 1)} rel="prev" className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-300 dark:border-gray-700 px-4 font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800">Previous</Link>
            : <span className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 dark:border-gray-800 px-4 font-semibold text-gray-400" aria-disabled="true">Previous</span>}
          <span className="text-gray-600 dark:text-gray-400">Page {p.pageNo} of {pages}</span>
          {p.pageNo < pages
            ? <Link href={hrefFor(p, p.pageNo + 1)} rel="next" className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-300 dark:border-gray-700 px-4 font-semibold text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800">Next</Link>
            : <span className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 dark:border-gray-800 px-4 font-semibold text-gray-400" aria-disabled="true">Next</span>}
        </nav>
      )}
    </div>
  );
}
