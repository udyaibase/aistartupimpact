'use client';

import { CompanyMark } from '@/components/ui/DefaultMarks';
import { useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight, MapPin, ChevronLeft, ChevronRight, Shapes } from 'lucide-react';
import SectionIcon from '@/components/startups/SectionIcon';

interface SimilarStartup {
  name: string;
  slug: string;
  tagline: string;
  logoUrl?: string | null;
  stage?: string;
  headquartersCity?: string;
  category?: string;
  businessType?: string;
  matchReason?: string;
}

interface Props {
  startups: SimilarStartup[];
}

const STAGE_LABELS: Record<string, string> = {
  BOOTSTRAPPED: 'Bootstrapped',
  IDEA: 'Idea',
  PRE_SEED: 'Pre-Seed',
  SEED: 'Seed',
  PRE_SERIES_A: 'Pre-Series A',
  SERIES_A: 'Series A',
  PRE_SERIES_B: 'Pre-Series B',
  SERIES_B: 'Series B',
  PRE_SERIES_C: 'Pre-Series C',
  SERIES_C: 'Series C',
  PRE_SERIES_D: 'Pre-Series D',
  SERIES_D: 'Series D',
  SERIES_E: 'Series E',
  SERIES_F: 'Series F',
  SERIES_G: 'Series G',
  SERIES_I: 'Series I',
  SERIES_J: 'Series J',
  GROWTH: 'Growth',
  PUBLIC: 'Public',
};

/** Card width in pixels; the arrows move by two cards. */
const CARD = 252;

export default function SimilarStartupsCarousel({ startups }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);

  if (!startups?.length) return null;

  const scroll = (dir: 'left' | 'right') => {
    scrollRef.current?.scrollBy({ left: (dir === 'left' ? -1 : 1) * (CARD + 12) * 2, behavior: 'smooth' });
  };
  const arrow = 'flex h-9 w-9 items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:border-gray-400 dark:hover:border-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors';

  return (
    <div className="mt-12 pt-8 border-t border-gray-200 dark:border-gray-800">
      <div className="flex items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="font-sora font-bold text-base sm:text-lg text-navy dark:text-white flex items-center gap-2.5"><SectionIcon><Shapes /></SectionIcon> Similar Startups</h2>
          <p className="text-[13px] text-gray-500 dark:text-gray-400 font-jakarta mt-1">Based on sector, stage and location</p>
        </div>
        {/* Arrows only when there is more than fits on a computer screen */}
        <div className={`${startups.length > 4 ? 'hidden sm:flex' : 'hidden'} items-center gap-2`}>
          <button type="button" onClick={() => scroll('left')} aria-label="Earlier startups" className={arrow}><ChevronLeft className="w-4 h-4" aria-hidden /></button>
          <button type="button" onClick={() => scroll('right')} aria-label="More startups" className={arrow}><ChevronRight className="w-4 h-4" aria-hidden /></button>
        </div>
      </div>

      <div ref={scrollRef} className="flex gap-3 overflow-x-auto scrollbar-hide pb-2 -mx-4 px-4 sm:mx-0 sm:px-0" style={{ scrollSnapType: 'x mandatory' }}>
        {startups.map((s) => (
          <Link
            key={s.slug}
            href={`/startups/${s.slug}`}
            style={{ scrollSnapAlign: 'start', width: CARD }}
            className="group flex shrink-0 flex-col rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 transition-colors hover:border-gray-400 dark:hover:border-gray-600"
          >
            {/* Logo beside the name and city */}
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800">
                {s.logoUrl ? (
                  <Image src={s.logoUrl} alt="" className="h-full w-full object-cover" width={44} height={44} sizes="44px" />
                ) : (
                  <span className="font-sora text-base font-bold text-gray-500 dark:text-gray-400" aria-hidden><CompanyMark /></span>
                )}
              </div>
              <div className="min-w-0">
                <h3 className="font-sora text-sm font-bold text-navy dark:text-white truncate group-hover:underline">{s.name}</h3>
                {s.headquartersCity && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400 font-jakarta">
                    <MapPin className="h-3 w-3 shrink-0" aria-hidden /><span className="truncate">{s.headquartersCity}</span>
                  </p>
                )}
              </div>
            </div>

            <p className="mt-3 flex-1 text-[13px] leading-relaxed text-gray-600 dark:text-gray-400 font-jakarta line-clamp-2">{s.tagline}</p>

            {/* Stage, and why it is here */}
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800 pt-3">
              {s.stage ? (
                <span className="rounded-full bg-gray-100 dark:bg-gray-800 px-2 py-0.5 text-[11px] font-semibold text-gray-700 dark:text-gray-300">{STAGE_LABELS[s.stage] || s.stage}</span>
              ) : <span />}
              <span className="flex min-w-0 items-center gap-1 text-[11px] font-medium text-gray-500 dark:text-gray-400 font-jakarta">
                <span className="truncate">{s.matchReason}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-gray-900 dark:group-hover:text-white" aria-hidden />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
