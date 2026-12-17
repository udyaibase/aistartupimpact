'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ImpactBand, ImpactScoreBreakdown } from '@/lib/impact-score';

/**
 * The impact score in a startup page's header: a ring with the number and a word that reads it (Early, Emerging,
 * Growing, Established, Leading). Pressing it opens how the score is made up: each part with the fact behind it and
 * its points, and what is simply not filled in. The formula is in packages/database/impact-score-formula.ts.
 */
const BAND_COLOR: Record<ImpactBand, string> = { Early: '#9CA3AF', Emerging: '#0EA5E9', Growing: '#10B981', Established: '#059669', Leading: '#4F46E5' };
const CIRCUMFERENCE = 2 * Math.PI * 15;

function Ring({ total, color }: { total: number; color: string }) {
  const shown = Math.max(0, Math.min(100, total));
  return (
    <svg viewBox="0 0 36 36" aria-hidden className="h-7 w-7 sm:h-[34px] sm:w-[34px] shrink-0">
      <circle cx="18" cy="18" r="15" fill="none" strokeWidth="3.5" className="stroke-gray-200 dark:stroke-gray-700" />
      <circle cx="18" cy="18" r="15" fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round"
        strokeDasharray={`${(shown / 100) * CIRCUMFERENCE} ${CIRCUMFERENCE}`} transform="rotate(-90 18 18)" />
      <text x="18" y="22" textAnchor="middle" fontSize="12" fontWeight="700" className="fill-gray-900 dark:fill-white font-sora">{shown}</text>
    </svg>
  );
}

export default function ImpactScoreBadge({ breakdown, aheadOf }: { breakdown: ImpactScoreBreakdown; /** Percent of other startups that score lower; null when not shown. */ aheadOf?: number | null }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  if (!breakdown.total) return null;
  const color = BAND_COLOR[breakdown.band];
  const parts = [
    { name: 'Funding', ...breakdown.funding },
    { name: 'Team', ...breakdown.employees },
    { name: 'Stage', ...breakdown.stage },
    { name: 'Years running', ...breakdown.age },
    { name: 'Trust', ...breakdown.trust },
    { name: 'Activity', ...breakdown.activity },
  ];

  return (
    <div ref={wrap} className="relative font-jakarta">
      <button ref={button} type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="dialog"
        aria-label={`Impact score ${breakdown.total} out of 100, ${breakdown.band}. Show how it is made up`}
        className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 py-0.5 pl-0.5 pr-1.5 sm:py-1 sm:pl-1 sm:pr-3 text-left hover:border-gray-300 dark:hover:border-gray-600 transition-colors">
        <Ring total={breakdown.total} color={color} />
        <span className="leading-tight">
          <span className="block text-xs sm:text-[13px] font-semibold text-gray-900 dark:text-white">{breakdown.band}</span>
          <span className="hidden sm:block text-[11px] text-gray-500 dark:text-gray-400">Impact score</span>
        </span>
        <ChevronDown className={`h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>

      {open && (
        <div role="dialog" aria-label="How the impact score is made up"
          className="absolute right-0 top-full z-dropdown mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-3.5 text-left shadow-xl">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[13px] font-semibold text-gray-900 dark:text-white">Impact score <span className="font-medium text-gray-500 dark:text-gray-400">· {breakdown.band}</span></span>
            <span className="font-sora text-base font-bold text-gray-900 dark:text-white">{breakdown.total}<span className="text-[11px] font-medium text-gray-500 dark:text-gray-400">/100</span></span>
          </div>
          {aheadOf ? <p className="mt-0.5 text-xs text-gray-600 dark:text-gray-400">Higher than {aheadOf}% of startups here.</p> : null}

          {/* One line per part: name, the fact behind it, points; a thin bar under it. */}
          <ul className="mt-2.5 space-y-2">
            {parts.map((p) => (
              <li key={p.name}>
                <div className="flex items-baseline gap-2 text-xs">
                  <span className="shrink-0 font-semibold text-gray-900 dark:text-white">{p.name}</span>
                  <span className="min-w-0 flex-1 leading-snug text-gray-600 dark:text-gray-400">{p.label}</span>
                  <span className="shrink-0 tabular-nums font-medium text-gray-700 dark:text-gray-300">{p.score}/{p.max}</span>
                </div>
                <div className="mt-1 h-[3px] overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                  <div className="h-full rounded-full" style={{ width: `${Math.round((p.score / p.max) * 100)}%`, backgroundColor: color }} />
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-2.5 border-t border-gray-100 dark:border-gray-800 pt-2 text-[11px] leading-snug text-gray-500 dark:text-gray-400">
            From the public facts on this page. Refreshed daily.
          </p>
        </div>
      )}
    </div>
  );
}
