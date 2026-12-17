'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Briefcase, CalendarDays, RefreshCw, X } from 'lucide-react';

const CARD = 'bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-[14px]';
const DAY = 86_400_000;

/** How long a closed prompt stays closed. The freshness prompt returns sooner: the question comes up again. */
const HIDE_DAYS = { stale: 30, hiring: 90, events: 90 } as const;
type Nudge = keyof typeof HIDE_DAYS;

/**
 * The dashboard's timely prompts: "is your profile still current?" and the introductions to hiring and events.
 * Each can be closed, and stays closed for a while in this browser (for this account only), so a prompt informs
 * without nagging. A prompt for something the founder already uses is never passed in.
 */
export default function DashboardNudges({ founderId, stale, showHiring, showEvents }: {
  founderId: string;
  /** Set when the startup's profile has not been edited for a long time. */
  stale: { name: string; href: string; months: number } | null;
  showHiring: boolean;
  showEvents: boolean;
}) {
  // Nothing shows until the browser has said what was closed, so a closed prompt never flashes back.
  const [hidden, setHidden] = useState<Record<Nudge, boolean> | null>(null);
  const key = (n: Nudge) => `founder_nudge:${founderId}:${n}`;

  useEffect(() => {
    const read = (n: Nudge) => {
      try {
        const until = Number(localStorage.getItem(key(n)) ?? 0);
        return Number.isFinite(until) && until > Date.now();
      } catch { return false; }
    };
    setHidden({ stale: read('stale'), hiring: read('hiring'), events: read('events') });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [founderId]);

  const close = (n: Nudge) => {
    try { localStorage.setItem(key(n), String(Date.now() + HIDE_DAYS[n] * DAY)); } catch { /* storage is off */ }
    setHidden((h) => (h ? { ...h, [n]: true } : h));
  };

  if (!hidden) return null;
  const closeBtn = (n: Nudge, label: string) => (
    <button type="button" onClick={() => close(n)} aria-label={label} className="shrink-0 -m-1.5 p-1.5 rounded-lg text-gray-500 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800">
      <X className="w-4 h-4" aria-hidden />
    </button>
  );

  const intros = [
    showHiring && !hidden.hiring && {
      n: 'hiring' as const, icon: Briefcase, title: 'Hiring? Post your roles here', href: '/founder/hiring', cta: 'Open hiring',
      points: ['Jobs appear on Udyaibase AI Jobs and your startup profile.', 'Posted under your verified startup, so candidates know it is real.', 'Add roles to your own website, and manage applicants in one place.'],
    },
    showEvents && !hidden.events && {
      n: 'events' as const, icon: CalendarDays, title: 'Hosting a demo day or meetup?', href: '/founder/events', cta: 'Open events',
      points: ['The event appears on your startup profile and the AI events page.', 'Registration and tickets are handled for you.', 'Guest check-in on the day.'],
    },
  ].filter(Boolean) as { n: Nudge; icon: typeof Briefcase; title: string; href: string; cta: string; points: string[] }[];

  if ((!stale || hidden.stale) && intros.length === 0) return null;

  return (
    <div className="space-y-4 mb-6">
      {stale && !hidden.stale && (
        <section aria-label="Keep your profile current" className={`${CARD} p-4 flex items-start gap-3`}>
          <span className="w-9 h-9 rounded-[10px] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 flex items-center justify-center shrink-0" aria-hidden><RefreshCw className="w-4 h-4" /></span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Is {stale.name}’s profile still current?</p>
            <p className="text-[13px] text-gray-600 dark:text-gray-400 mt-0.5">You last updated it about {stale.months} months ago. New funding, team or product news keeps visitors up to date.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={stale.href} className="inline-flex items-center min-h-[40px] px-4 rounded-[10px] bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold hover:bg-gray-800 dark:hover:bg-gray-100">Update profile</Link>
              <button type="button" onClick={() => close('stale')} className="inline-flex items-center min-h-[40px] px-4 rounded-[10px] border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800">Yes, it’s current</button>
            </div>
          </div>
        </section>
      )}

      {intros.length > 0 && (
        <div className={`grid grid-cols-1 ${intros.length > 1 ? 'md:grid-cols-2' : ''} gap-3 sm:gap-4`}>
          {intros.map((c) => (
            <section key={c.n} aria-label={c.title} className={`${CARD} p-4 flex flex-col`}>
              <div className="flex items-start gap-3">
                <span className="w-9 h-9 rounded-[10px] bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 flex items-center justify-center shrink-0" aria-hidden><c.icon className="w-4 h-4" /></span>
                <p className="flex-1 min-w-0 pt-1.5 text-sm font-semibold text-gray-900 dark:text-white">{c.title}</p>
                {closeBtn(c.n, `Hide: ${c.title}`)}
              </div>
              <ul className="mt-3 space-y-1.5 text-[13px] text-gray-600 dark:text-gray-400 list-disc pl-5 flex-1">
                {c.points.map((p) => <li key={p}>{p}</li>)}
              </ul>
              <Link href={c.href} className="mt-4 inline-flex items-center justify-center min-h-[40px] px-4 rounded-[10px] border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-800 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-gray-800 self-start">{c.cta}</Link>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
