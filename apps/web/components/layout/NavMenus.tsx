'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import {
  ArrowRight, BookOpen, Briefcase, Building2, CalendarDays, ChevronDown, Flag, Megaphone, Rocket, TrendingUp, Wrench,
  type LucideIcon,
} from 'lucide-react';
import { eventInstant, cleanTimeZone } from '@/lib/events/zoned-time';
import { eventPriceLabel } from '@/lib/events/price-label';

/**
 * The desktop header menus: four groups, each opening one panel with its pages on the left and one highlighted
 * card on the right. A panel opens on hover or click, and with the keyboard (Enter, Space or Down on a group;
 * Escape closes and puts focus back). Every link goes to a page that exists.
 */

type Item = { label: string; hint: string; href: string; icon: LucideIcon };
type Feature = { eyebrow: string; title: string; text: string; cta: string; href: string; tone: 'dark' | 'brand' | 'light' };
type Group = { key: string; label: string; items: Item[]; feature: Feature };

const GROUPS: Group[] = [
  {
    key: 'explore', label: 'Explore',
    items: [
      { label: 'AI Startups', hint: 'Directory of India’s AI startups', href: '/startups', icon: Building2 },
      { label: 'AI Tools', hint: 'Find and compare AI tools', href: '/tools', icon: Wrench },
      { label: 'India AI', hint: 'Cities, policy and the ecosystem', href: '/india-ai', icon: Flag },
    ],
    feature: { eyebrow: 'The directory', title: 'India’s AI ecosystem, in one place', text: 'Startups, tools and the people building them.', cta: 'Start exploring', href: '/startups', tone: 'dark' },
  },
  {
    key: 'community', label: 'Community',
    items: [
      { label: 'Founder Stories', hint: 'How Indian AI founders built it', href: '/stories', icon: BookOpen },
      { label: 'Events', hint: 'Hackathons, meetups and summits', href: '/events', icon: CalendarDays },
    ],
    // Replaced by the next real upcoming event once it has loaded (see useNextEvent).
    feature: { eyebrow: 'AI events', title: 'Meet the people building AI in India', text: 'Meetups, workshops and hackathons near you.', cta: 'Browse events', href: '/events', tone: 'brand' },
  },
  {
    key: 'opportunities', label: 'Opportunities',
    items: [
      { label: 'Funding', hint: 'Rounds, investors and deal data', href: '/funding', icon: TrendingUp },
      { label: 'AI Jobs', hint: 'Roles at AI startups across India', href: '/jobs', icon: Briefcase },
    ],
    feature: { eyebrow: 'Hiring?', title: 'Reach people who want to work in AI', text: 'Post a role and screen applicants in one place.', cta: 'Post a job', href: '/employer/signup', tone: 'light' },
  },
  {
    key: 'founders', label: 'For founders',
    items: [
      { label: 'List your startup', hint: 'Get discovered in the directory', href: '/submit-startup', icon: Rocket },
      { label: 'Submit an AI tool', hint: 'Put it in front of people who use AI', href: '/submit-tool', icon: Wrench },
      { label: 'Host an event', hint: 'Publish and manage registrations', href: '/organizer/signup', icon: Megaphone },
      { label: 'Post a job', hint: 'Hire through the built-in hiring tools', href: '/employer/signup', icon: Briefcase },
    ],
    feature: { eyebrow: 'Founder stories', title: 'Share how you’re building', text: 'Write your startup’s story from the founder portal.', cta: 'Pitch your story', href: '/founder/content', tone: 'dark' },
  },
];

/** The next upcoming event, fetched once the first time the Community menu opens. Null until then, or if there is none. */
function useNextEvent(wanted: boolean): Feature | null {
  const [feature, setFeature] = useState<Feature | null>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    fetch('/api/events/search?when=upcoming')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const e = d?.events?.[0];
        if (!e?.slug || !e?.title || !e?.startAt) return;
        const when = eventInstant(e.startAt).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: cleanTimeZone(e.timezone) });
        const where = e.format === 'VIRTUAL' ? 'Online' : e.venueName || '';
        const price = e.sourceUrl ? '' : eventPriceLabel([e.minPricePaise, e.maxPricePaise]).label;
        setFeature({
          eyebrow: 'Upcoming event', title: String(e.title), text: [when, where, price].filter(Boolean).join(' · '),
          cta: e.sourceUrl ? 'See the event' : 'Register now', href: `/events/${e.slug}`, tone: 'brand',
        });
      })
      .catch(() => {});
  }, [wanted]);
  return feature;
}

export default function NavMenus({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const closeTimer = useRef<number | null>(null);
  const root = useRef<HTMLElement>(null);
  const nextEvent = useNextEvent(open === 'community');

  const cancelClose = () => { if (closeTimer.current) { window.clearTimeout(closeTimer.current); closeTimer.current = null; } };
  // A short pause before closing, so moving the pointer from the group name down to its panel doesn't shut it.
  const closeSoon = () => { cancelClose(); closeTimer.current = window.setTimeout(() => setOpen(null), 140); };
  const close = useCallback((refocus = false) => {
    setOpen((was) => {
      if (refocus && was) root.current?.querySelector<HTMLButtonElement>(`[data-nav-trigger="${was}"]`)?.focus();
      return null;
    });
  }, []);

  useEffect(() => { setOpen(null); }, [pathname]);
  useEffect(() => () => cancelClose(), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(true); };
    const onDown = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) close(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onDown); };
  }, [open, close]);

  const isHere = (href: string) => pathname === href || !!pathname?.startsWith(`${href}/`);
  const current = GROUPS.find((g) => g.key === open) ?? null;
  const feature = current ? (current.key === 'community' && nextEvent ? nextEvent : current.feature) : null;

  return (
    <nav ref={root} aria-label="Main" className="hidden lg:block" onMouseLeave={closeSoon} onMouseEnter={cancelClose}>
      <ul className="flex items-center xl:gap-1.5">
        {GROUPS.map((g) => {
          const active = g.items.some((i) => isHere(i.href));
          const shown = open === g.key;
          return (
            <li key={g.key}>
              <button
                type="button" data-nav-trigger={g.key} aria-expanded={shown} aria-controls="site-menu-panel"
                onMouseEnter={() => { cancelClose(); setOpen(g.key); }}
                onClick={() => setOpen(shown ? null : g.key)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(g.key); window.setTimeout(() => root.current?.querySelector<HTMLAnchorElement>('#site-menu-panel a')?.focus(), 0); }
                }}
                className={`inline-flex items-center gap-1.5 px-2 xl:px-3 py-2 whitespace-nowrap rounded-full font-jakarta text-sm xl:text-[15px] xl:h-10 xl:px-4 font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  shown ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900'
                    : active ? 'bg-brand/10 text-brand' : 'text-gray-800 hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-800'}`}
              >
                {g.label}
                <ChevronDown aria-hidden className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} />
              </button>
            </li>
          );
        })}
      </ul>

      {current && feature && (
        <div id="site-menu-panel" className="absolute left-1/2 top-full z-overlay w-[min(740px,calc(100vw-2rem))] -translate-x-1/2 pt-3">
          <div className="nav-menu-in grid grid-cols-[minmax(0,1fr)_300px] gap-3 rounded-[28px] border border-gray-200 bg-white p-3 shadow-[0_24px_60px_rgba(11,15,25,0.16)] dark:border-gray-800 dark:bg-gray-900 dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
            <ul className="flex flex-col gap-0.5">
              {current.items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} onClick={() => close()} aria-current={isHere(i.href) ? 'page' : undefined}
                    className="group flex items-center gap-3.5 rounded-2xl px-3 py-3 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:bg-gray-100 focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-gray-800 dark:focus-visible:bg-gray-800">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand transition-colors group-hover:bg-brand group-hover:text-white"><i.icon aria-hidden className="h-[18px] w-[18px]" /></span>
                    <span className="min-w-0">
                      <span className="block font-jakarta text-[15px] font-semibold text-gray-900 dark:text-white">{i.label}</span>
                      <span className="block truncate font-jakarta text-[13px] text-gray-500 dark:text-gray-400">{i.hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href={feature.href} onClick={() => close()}
              className={`group relative flex min-h-[224px] flex-col overflow-hidden rounded-[20px] p-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900 ${
                feature.tone === 'brand' ? 'bg-brand-800 text-white'
                  : feature.tone === 'light' ? 'border border-gray-200 bg-gray-100 text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white'
                    : 'bg-gray-950 text-white dark:bg-black'}`}>
              {/* Two faint rings in the corner, as in the design: decoration only. */}
              {feature.tone !== 'light' && (
                <>
                  <span aria-hidden className="pointer-events-none absolute -right-8 -top-8 h-32 w-32 rounded-full border border-white/10" />
                  <span aria-hidden className="pointer-events-none absolute -right-2 top-2 h-20 w-20 rounded-full border border-white/10" />
                </>
              )}
              <span className={`font-jakarta text-[10px] font-bold uppercase tracking-[0.14em] ${feature.tone === 'brand' ? 'text-white/70' : feature.tone === 'light' ? 'text-brand-800 dark:text-brand-300' : 'text-brand-300'}`}>{feature.eyebrow}</span>
              <span className="mt-auto pt-10 font-sora text-lg font-bold leading-snug">{feature.title}</span>
              <span className={`mt-1.5 font-jakarta text-[13px] leading-snug ${feature.tone === 'light' ? 'text-gray-600 dark:text-gray-300' : 'text-white/75'}`}>{feature.text}</span>
              <span className={`mt-4 inline-flex items-center gap-1 font-jakarta text-[13px] font-semibold ${feature.tone === 'light' ? 'text-brand-800 dark:text-brand-300' : ''}`}>
                {feature.cta} <ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
              </span>
            </Link>
          </div>
        </div>
      )}
    </nav>
  );
}
