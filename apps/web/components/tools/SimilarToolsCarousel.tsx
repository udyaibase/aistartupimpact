'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Shapes } from 'lucide-react';
import SectionIcon from '@/components/startups/SectionIcon';
import ToolMiniCard from '@/components/tools/ToolMiniCard';

interface SimilarTool {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  logoUrl: string | null;
  avgRating: string | null;
  pricingModel: string;
  websiteUrl: string;
  categoryName: string;
  categorySlug?: string;
  matchType?: string;
}

interface Props {
  tools: SimilarTool[];
  categoryName?: string;
  categorySlug?: string;
}

/**
 * The line under "Similar tools". When the category runs short the list is topped up from other categories,
 * so the line only promises "more X tools" when every card really is one.
 */
export function similarToolsSubtitle(tools: Pick<SimilarTool, 'matchType'>[], categoryName?: string): string {
  const same = tools.filter((t) => t.matchType === 'same-category').length;
  if (!categoryName || same === 0) return 'Popular tools you might like';
  if (same === tools.length) return `More ${categoryName} tools you might like`;
  return `More ${categoryName} tools, then other popular picks`;
}

export default function SimilarToolsCarousel({ tools, categoryName, categorySlug }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!tools?.length) return null;

  const scroll = (dir: 'left' | 'right') => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({ left: dir === 'left' ? -460 : 460, behavior: 'smooth' });
  };

  const hasSameCategory = tools.some((t) => t.matchType === 'same-category');

  return (
    <div className="mt-12 pt-8 border-t border-gray-200 dark:border-gray-800">
      <div className="flex items-end justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h2 className="font-sora font-bold text-base sm:text-xl text-navy dark:text-white flex items-center gap-2.5"><SectionIcon><Shapes /></SectionIcon> Similar tools</h2>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta mt-0.5">
            {similarToolsSubtitle(tools, categoryName)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {categorySlug && hasSameCategory && (
            <Link href={`/tools/all?category=${categorySlug}`} className="text-sm text-brand font-semibold hover:underline font-jakarta mr-1">
              View all
            </Link>
          )}
          <button
            type="button"
            onClick={() => scroll('left')}
            aria-label="Scroll similar tools left"
            className="hidden sm:flex w-9 h-9 rounded-full border border-gray-200 dark:border-gray-700 items-center justify-center hover:border-brand hover:text-brand transition-colors text-gray-500"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scroll('right')}
            aria-label="Scroll similar tools right"
            className="hidden sm:flex w-9 h-9 rounded-full border border-gray-200 dark:border-gray-700 items-center justify-center hover:border-brand hover:text-brand transition-colors text-gray-500"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex gap-4 overflow-x-auto scrollbar-hide pb-2 snap-x snap-mandatory"
      >
        {tools.map((tool) => (
          <div key={tool.slug} className="snap-start shrink-0 w-[240px]">
            <ToolMiniCard tool={tool} />
          </div>
        ))}
      </div>
    </div>
  );
}
