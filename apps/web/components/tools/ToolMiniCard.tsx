import { ToolMark } from '@/components/ui/DefaultMarks';
import Image from 'next/image';
import { Star } from 'lucide-react';
import IntentLink from '@/components/IntentLink';

/** A tool as either list hands it over (the directory's shape, or the discovery queries'). */
export interface MiniTool {
  id: string;
  slug: string;
  name: string;
  tagline?: string | null;
  logoUrl?: string | null;
  rating?: number | null;
  avgRating?: number | string | null;
  pricing?: string | null;
  pricingModel?: string | null;
  category?: string | null;
  parentCategory?: string | null;
  categoryName?: string | null;
}

const PRICE_LABEL: Record<string, string> = {
  FREE: 'Free', FREEMIUM: 'Freemium', PAID: 'Paid', OPEN_SOURCE: 'Open source', ENTERPRISE: 'Enterprise', CONTACT: 'Contact sales',
};
export function priceLabel(pricing?: string | null): string {
  if (!pricing) return '';
  return PRICE_LABEL[pricing.toUpperCase().replace(/\s+/g, '_')] || pricing.charAt(0).toUpperCase() + pricing.slice(1).toLowerCase();
}

/**
 * The price on a tool card. One accent only, so "no cost" can be spotted while scanning: free and open source are
 * green, freemium is grey with a green dot (it has a free tier), and everything paid is plain grey.
 */
export function PriceChip({ pricing }: { pricing?: string | null }) {
  const label = priceLabel(pricing);
  if (!label) return null;
  const kind = String(pricing).toUpperCase().replace(/\s+/g, '_');
  // Anything a person can start using without paying reads green; the rest stays grey.
  const free = kind === 'FREE' || kind === 'OPEN_SOURCE' || kind === 'FREEMIUM';
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold font-jakarta ${
      free
        ? 'bg-green-50 dark:bg-green-900/25 text-green-700 dark:text-green-400'
        : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'
    }`}>
      {label}
    </span>
  );
}

/**
 * The small tool card on the AI Tools home page. Same look as the cards in the full list (white or dark card,
 * hairline border, logo, name, category, one line, rating and price), kept neutral: one colour for every price.
 */
export default function ToolMiniCard({ tool, className = '' }: { tool: MiniTool; className?: string }) {
  const rating = Number(tool.rating ?? tool.avgRating ?? 0);
  const category = tool.parentCategory || tool.category || tool.categoryName;
  return (
    <IntentLink
      href={`/tools/${tool.slug}`}
      className={`group flex h-full flex-col gap-2.5 rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-colors hover:border-gray-300 dark:hover:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-700/50 bg-white dark:bg-gray-800">
          {tool.logoUrl ? (
            <Image src={tool.logoUrl} alt="" width={40} height={40} sizes="40px" className="h-full w-full object-cover" />
          ) : (
            <span className="font-sora text-sm font-bold text-gray-500 dark:text-gray-400"><ToolMark /></span>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-sora text-[15px] sm:text-sm font-bold text-navy dark:text-white line-clamp-1 transition-colors group-hover:text-brand">{tool.name}</h3>
          {category && <p className="mt-0.5 text-xs text-gray-400 font-jakarta line-clamp-1">{category}</p>}
        </div>
      </div>
      <p className="flex-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400 font-jakarta line-clamp-2">{tool.tagline}</p>
      <div className="flex items-center justify-between border-t border-gray-100 dark:border-gray-800 pt-2.5">
        {rating > 0 ? (
          <span className="flex items-center gap-1 text-xs font-bold text-gray-700 dark:text-gray-300">
            <Star className="h-3.5 w-3.5 fill-yellow-500 text-yellow-500" aria-hidden /> {rating.toFixed(1)}
          </span>
        ) : (
          <span className="text-xs text-gray-400 font-jakarta">Not rated yet</span>
        )}
        <PriceChip pricing={tool.pricing ?? tool.pricingModel} />
      </div>
    </IntentLink>
  );
}
