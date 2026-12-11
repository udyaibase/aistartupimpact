import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Metadata } from 'next';
import { sql } from '@/lib/db';
import { jsonLd } from '@/lib/json-ld';
import { generateBreadcrumbSchema, generateCollectionPageSchema, generateItemListSchema } from '@/lib/seo';
import { parseDirectoryQuery, searchDirectory } from '@/lib/startups/directory';
import { Suspense } from 'react';
import FounderActionButton from '@/components/auth/FounderActionButton';
import { ChevronRight, Plus } from 'lucide-react';

const StartupSearch = dynamic(() => import('@/components/StartupSearch'));

// Admin and founder edits refresh this page on demand (lib/revalidate.ts); the timer is a fallback.
export const revalidate = 300;

/** Rounded down so the "+" stays true (816 → "810+"). */
const roundedCount = (n: number) => (n >= 100 ? `${Math.floor(n / 10) * 10}+` : n > 0 ? `${n}` : '');

// The description used to claim "1000+" startups; the count is now live.
export async function generateMetadata(): Promise<Metadata> {
  const n = roundedCount(await getDirectorySize());
  return {
    title: `All AI Startups: Search and Filter ${n ? `${n} ` : ''}Startups`,
    description: `Every AI startup in the Udyaibase directory${n ? ` (${n})` : ''}. Search in plain words and filter by sector, funding stage, city, team size and funding.`,
    // Filters and sorting are not separate pages; they all point back here.
    alternates: { canonical: 'https://udyaibase.com/startups/all' },
    openGraph: { title: 'All AI Startups', url: 'https://udyaibase.com/startups/all', type: 'website', images: [{ url: '/og-image.webp', width: 2250, height: 1181 }] },
  };
}

/** Size of the whole directory for the heading — independent of any search or filter in the URL. */
async function getDirectorySize() {
  try {
    const rows = await sql`SELECT COUNT(*)::int AS n FROM "Startup" WHERE "deletedAt" IS NULL AND "isApproved" = true`;
    return Number((rows[0] as any)?.n ?? 0);
  } catch {
    return 0;
  }
}

async function getUniqueCities() {
  try {
    const rows = await sql`
      SELECT "headquartersCity" AS city, COUNT(*) as count
      FROM "Startup"
      WHERE "deletedAt" IS NULL 
        AND "isApproved" = true 
        AND "headquartersCity" IS NOT NULL 
        AND "headquartersCity" != ''
      GROUP BY "headquartersCity"
      ORDER BY count DESC
      LIMIT 20
    `;
    return rows.map((r: any) => r.city);
  } catch (e) {
    console.error('getUniqueCities error:', e);
    return ['Bengaluru', 'Mumbai', 'Delhi', 'Gurugram', 'Noida', 'Hyderabad', 'Pune', 'Chennai'];
  }
}

// The full, searchable list (the /startups home links here). Rendered without the URL's filters so the page can be cached; StartupSearch applies them after load.
export default async function AllStartupsPage() {
  const [cities, directorySize, initial] = await Promise.all([
    getUniqueCities(),
    getDirectorySize(),
    searchDirectory({ ...parseDirectoryQuery(() => undefined), page: 1, limit: 30, facets: true }).catch((e) => {
      console.error('startups directory error:', e instanceof Error ? e.message : e);
      return { startups: [], total: 0, counts: { all: 0, funded: 0, unfunded: 0 }, understood: null, funding: null, facets: null };
    }),
  ]);
  const total = initial.total ?? 0;
  const counts = initial.counts ?? { all: total, funded: 0, unfunded: 0 };

  const pageUrl = 'https://udyaibase.com/startups/all';
  const collectionSchema = generateCollectionPageSchema({
    name: 'All AI Startups',
    description: 'Every AI startup in the directory, searchable by sector, funding stage and city.',
    url: pageUrl,
  });
  const listed = ((initial.startups ?? []) as any[]).slice(0, 30);
  const itemListSchema = listed.length
    ? generateItemListSchema({
        name: 'AI Startups',
        description: 'AI startups listed on Udyaibase.',
        url: pageUrl,
        items: listed.map((st, i) => ({ position: i + 1, name: String(st.name).trim(), url: `https://udyaibase.com/startups/${st.slug}`, description: st.tagline || undefined })),
      })
    : null;
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: 'https://udyaibase.com' },
    { name: 'AI Startups', url: 'https://udyaibase.com/startups' },
    { name: 'All startups', url: pageUrl },
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:py-10 pb-24 sm:pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(collectionSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />
      {itemListSchema && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemListSchema) }} />}
      {/* Breadcrumb, title and the founder action: the same header as AI Jobs */}
      <nav className="hidden sm:flex items-center gap-1.5 text-xs font-jakarta text-gray-400 dark:text-gray-500 mb-4">
        <Link href="/" className="hover:text-brand transition-colors">Home</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <Link href="/startups" className="hover:text-brand transition-colors">AI Startups</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <span className="text-gray-600 dark:text-gray-300">All startups</span>
      </nav>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 mb-4">
        <div>
          <h1 className="font-sora font-extrabold text-2xl sm:text-3xl text-navy dark:text-white">
            All AI startups
          </h1>
          <p className="text-gray-500 dark:text-gray-400 font-jakarta text-sm mt-1">
            {(directorySize || counts.all) > 0 ? `${directorySize || counts.all} AI startups` : 'AI startups'} by sector, stage and city, with their founders and funding. Updated daily.
          </p>
        </div>
        <FounderActionButton
          href="/founder/startups/new"
          className="self-start sm:self-auto shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-md border border-brand text-brand bg-transparent font-jakarta text-sm font-semibold hover:bg-brand/5 transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden /> Submit startup
        </FounderActionButton>
      </div>

      <Suspense fallback={<div className="h-12 bg-gray-100 dark:bg-gray-800 rounded-md animate-pulse" />}>
        <StartupSearch
          initialStartups={initial.startups as any}
          initialTotal={total}
          initialCounts={counts}
          initialUnderstood={initial.understood}
          initialFunding={initial.funding as any}
          initialFacets={initial.facets}
          cities={cities}
        />
      </Suspense>
    </div>
  );
}
