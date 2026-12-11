import { jsonLd } from '@/lib/json-ld';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { ChevronRight } from 'lucide-react';
import { generateItemListSchema, generateBreadcrumbSchema } from '@/lib/seo';
import FounderActionButton from '@/components/auth/FounderActionButton';
import ToolsListWithComparison from '@/components/ToolsListWithComparison';
import { getDirectoryToolsDirect, getToolTagGroupsForFilterDirect, getToolTagMappingsDirect } from '@/lib/db';
import { computeToolFacets, trimTagGroups } from '@/lib/tools/facets';

/** Tools on one page of the list. */
const PAGE_SIZE = 24;
const SITE = 'https://udyaibase.com';

type Props = { searchParams: Promise<{ page?: string | string[] }> };

/** The page asked for: 1 when absent or unreadable. */
function pageFrom(raw: string | string[] | undefined): number {
  const n = parseInt(Array.isArray(raw) ? raw[0] : raw || '', 10);
  return Number.isFinite(n) && n > 1 ? n : 1;
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const page = pageFrom((await searchParams).page);
  const suffix = page > 1 ? ` (page ${page})` : '';
  const url = page > 1 ? `${SITE}/tools/all?page=${page}` : `${SITE}/tools/all`;
  return {
    title: `All AI Tools: Search, Filter and Compare${suffix}`,
    description: `Every AI tool in the Udyaibase directory${suffix}. Search by what you need, filter by category, price and features, and compare up to three side by side.`,
    // Each page of the list is its own address; filters and sorting are not, so they all point back here.
    alternates: { canonical: url },
    openGraph: { title: `All AI Tools${suffix}`, type: 'website', url, siteName: 'Udyaibase', images: [{ url: `${SITE}/og-image.webp`, width: 2250, height: 1181 }] },
  };
}

export default async function AllToolsPage({ searchParams }: Props) {
  const page = pageFrom((await searchParams).page);
  const [picks, tagGroups, toolTagMap] = await Promise.all([
    getDirectoryToolsDirect(),
    getToolTagGroupsForFilterDirect(),
    getToolTagMappingsDirect(),
  ]);

  // The same order the list uses by default (top rated), cut to this page.
  const ordered = [...picks].sort((a: any, b: any) => b.rating - a.rating);
  const pageCount = Math.max(1, Math.ceil(ordered.length / PAGE_SIZE));
  if (page > pageCount) notFound();
  const pageTools = ordered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const facets = computeToolFacets(picks, toolTagMap);
  const pageTagMap = Object.fromEntries(pageTools.map((p: any) => [p.id, toolTagMap[p.id] || []]));
  const pageTagGroups = trimTagGroups(tagGroups as any[], facets, pageTools, toolTagMap);

  const itemListSchema = generateItemListSchema({
    name: 'All AI tools',
    description: 'AI tools reviewed and rated by the Udyaibase editorial team.',
    url: page > 1 ? `${SITE}/tools/all?page=${page}` : `${SITE}/tools/all`,
    items: pageTools.map((t: any, i: number) => ({
      position: (page - 1) * PAGE_SIZE + i + 1,
      name: t.name,
      url: `${SITE}/tools/${t.slug}`,
      description: t.tagline,
    })),
  });
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: 'Home', url: SITE },
    { name: 'AI Tools', url: `${SITE}/tools` },
    { name: 'All tools', url: `${SITE}/tools/all` },
  ]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-24 sm:pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(itemListSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbSchema) }} />

      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm font-jakarta text-gray-400 mb-4">
        <Link href="/" className="hover:text-brand">Home</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <Link href="/tools" className="hover:text-brand">AI Tools</Link>
        <ChevronRight className="w-3 h-3" aria-hidden />
        <span className="text-gray-600 dark:text-gray-300">All tools</span>
      </nav>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-5 sm:mb-6">
        <div>
          <h1 className="font-sora font-extrabold text-xl sm:text-2xl md:text-3xl text-navy dark:text-white leading-tight tracking-tight">
            Find the right tool
          </h1>
          <p className="text-gray-500 dark:text-gray-400 font-jakarta text-xs sm:text-sm mt-1 sm:mt-2">
            {ordered.length.toLocaleString('en-IN')} AI tools. Search by what you need, filter, and compare up to three.
          </p>
        </div>
        <FounderActionButton
          href="/founder/tools/new"
          className="inline-flex items-center justify-center min-h-[40px] px-4 rounded-lg border border-brand text-brand bg-transparent hover:bg-brand/5 font-semibold font-jakarta text-sm transition-colors whitespace-nowrap text-center shrink-0 w-full md:w-auto"
        >
          Submit your tool
        </FounderActionButton>
      </div>

      <ToolsListWithComparison
        picks={pageTools as any}
        tagGroups={pageTagGroups as any}
        toolTagMap={pageTagMap}
        facets={facets}
        fullDataUrl="/api/tools/directory"
        paginate={{ pageSize: PAGE_SIZE, initialPage: page }}
        sidebar
      />
    </div>
  );
}
