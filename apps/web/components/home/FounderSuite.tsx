'use client';

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import Image from 'next/image';
import { BadgeCheck, CalendarDays, Columns3, FileText, LineChart, QrCode, Sparkles, Users, Wrench } from 'lucide-react';

type Tab = 'profile' | 'hiring' | 'events';
const TABS: { id: Tab; name: string }[] = [
  { id: 'profile', name: 'Founder portal' },
  { id: 'hiring', name: 'Hiring portal' },
  { id: 'events', name: 'Event portal' },
];

type Panel = { eyebrow: string; title: string; lede: string; points: { icon: ReactNode; title: string; text: string }[]; cta: { label: string; href: string }; more?: { label: string; href: string } };

const PANELS: Record<Tab, Panel> = {
  profile: {
    eyebrow: 'Free',
    title: 'Run your startup from one portal.',
    lede: 'Your startup page, AI tool, posts and team in one free account.',
    points: [
      { icon: <BadgeCheck />, title: 'A verified startup page', text: 'Claim it and verify by work email or domain.' },
      { icon: <Wrench />, title: 'List your AI tool and post updates', text: 'Share milestones and stories on your page.' },
      { icon: <LineChart />, title: "See who's looking", text: 'Views, clicks and where they came from.' },
    ],
    cta: { label: 'Add your startup free', href: '/submit-startup' },
  },
  hiring: {
    eyebrow: 'Free plan',
    title: 'Hire AI talent faster.',
    lede: 'AI does the first read. You make the call.',
    points: [
      { icon: <Sparkles />, title: 'Match score and AI review', text: 'Strong, good or fair. Names hidden from the AI.' },
      { icon: <Columns3 />, title: 'Hiring board', text: 'Drag people from New to Hired.' },
      { icon: <FileText />, title: 'Paste a job description', text: 'AI fills in the listing for you.' },
    ],
    cta: { label: 'Post a job free', href: '/employer/signup' },
    more: { label: 'See plans', href: '/hire/pricing' },
  },
  events: {
    eyebrow: 'Free to start',
    title: 'Run AI events people show up to.',
    lede: 'Page, registration, tickets and check-in in one place.',
    points: [
      { icon: <CalendarDays />, title: 'Registration and tickets', text: 'QR tickets and calendar invites by email.' },
      { icon: <QrCode />, title: 'QR check-in at the door', text: 'Any phone camera. Walk-ins too.' },
      { icon: <Users />, title: 'Team roles', text: 'Admin, manager or check-in only.' },
    ],
    cta: { label: 'List an event free', href: '/organizer/signup' },
  },
};

export type SuiteLive = {
  startup: { name: string; slug: string; logoUrl: string | null; line: string; impactScore: number; isVerified: boolean; facts: { label: string; value: string }[] } | null;
  event: { title: string; registered: number; capacity: number | null; when: string } | null;
  jobTitle: string | null;
};

const tile = 'rounded-md bg-gray-50 p-3 dark:bg-gray-800/60';
const small = 'font-jakarta text-xs text-gray-500 dark:text-gray-400';
const frame = 'hidden rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 lg:block';
const tag = 'mb-3 font-jakarta text-[11px] font-semibold uppercase tracking-wider text-gray-400';

/**
 * The picture beside each tab. The startup page and the event are real, public records from the site. The hiring
 * board is a drawing with made-up candidates (applications are private), and its frame says so.
 */
function Mock({ tab, live }: { tab: Tab; live: SuiteLive }) {
  if (tab === 'profile') {
    const s = live.startup;
    if (!s) return null;
    return (
      <Link href={`/startups/${s.slug}`} className={`${frame} transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:border-gray-500`}>
        <p className={tag}>A real page on Udyaibase</p>
        <span className="flex items-center gap-3 border-b border-gray-100 pb-4 dark:border-gray-800">
          {s.logoUrl
            ? <Image src={s.logoUrl} alt="" width={48} height={48} sizes="48px" className="h-12 w-12 shrink-0 rounded-lg border border-gray-100 bg-white object-contain dark:border-gray-700" />
            : <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-gray-900 font-sora text-sm font-bold text-white dark:bg-white dark:text-gray-900">{s.name.slice(0, 2).toUpperCase()}</span>}
          <span className="min-w-0 flex-1">
            <b className="flex flex-wrap items-center gap-2 font-sora text-base font-semibold text-gray-900 dark:text-white">{s.name}
              {s.isVerified && <span className="rounded-full bg-green-50 px-2 py-0.5 font-jakarta text-[11px] font-semibold text-green-800 dark:bg-green-900/30 dark:text-green-300">✓ Verified</span>}</b>
            <span className={small}>{s.line}</span>
          </span>
          {s.impactScore > 0 && (
            <span className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-4 border-brand border-l-gray-200 text-center leading-none dark:border-l-gray-700">
              <span><b className="block font-sora text-base text-gray-900 dark:text-white">{s.impactScore}</b><span className="font-jakarta text-[10px] text-gray-500">Impact</span></span>
            </span>
          )}
        </span>
        <span className="mt-3 grid grid-cols-2 gap-2.5">
          {s.facts.map((f) => (
            <span key={f.label} className={`${tile} block`}>
              <span className={`${small} block`}>{f.label}</span>
              <b className="mt-1 block font-sora text-lg font-semibold text-gray-900 dark:text-white">{f.value}</b>
            </span>
          ))}
        </span>
        <span className="mt-3 block font-jakarta text-[13px] font-semibold text-gray-900 dark:text-white">Open {s.name}&apos;s page <span aria-hidden>→</span></span>
      </Link>
    );
  }
  if (tab === 'events') {
    const e = live.event;
    if (!e) return null;
    const pct = e.capacity ? Math.min(100, Math.round((e.registered / e.capacity) * 100)) : null;
    return (
      <div className={frame}>
        <p className={tag}>A real event on Udyaibase</p>
        <div className="border-b border-gray-100 pb-3 dark:border-gray-800">
          <b className="block font-sora text-sm font-semibold text-gray-900 dark:text-white">{e.title}</b>
          <span className={small}>{e.when}</span>
        </div>
        <div className={`${tile} mt-3`}>
          <span className={small}>Registered so far</span>
          <b className="mt-1 block font-sora text-2xl font-bold text-gray-900 dark:text-white">{e.registered.toLocaleString('en-IN')}{e.capacity ? <span className="font-jakarta text-sm font-normal text-gray-500"> of {e.capacity.toLocaleString('en-IN')} seats</span> : null}</b>
          {pct != null && <span className="mt-3 block h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700"><i style={{ width: `${pct}%` }} className="block h-full rounded-full bg-brand" /></span>}
        </div>
        <div className="mt-2.5 flex items-center gap-3 rounded-md border border-gray-100 p-3 dark:border-gray-800">
          <span aria-hidden className="grid h-10 w-10 place-items-center rounded-md bg-gray-900 text-white dark:bg-white dark:text-gray-900"><QrCode className="h-4 w-4" /></span>
          <span className="flex-1"><b className="block font-jakarta text-[13px] font-semibold text-gray-900 dark:text-white">Scan to check in</b><span className={small}>Each ticket carries a QR code for the door</span></span>
        </div>
      </div>
    );
  }
  return (
    <div aria-hidden className={frame}>
      <p className={tag}>Illustration · candidates are made up</p>
      <div className="flex items-center justify-between border-b border-gray-100 pb-3 dark:border-gray-800">
        <b className="font-sora text-sm font-semibold text-gray-900 dark:text-white">{live.jobTitle || 'ML Engineer'}</b><span className={small}>Hiring board</span>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {([['New', [['Candidate A', '4 yrs · Pune', 'Strong'], ['Candidate B', '2 yrs · Remote', 'Good'], ['Candidate C', '1 yr · Hyderabad', 'Fair']]],
          ['Screening', [['Candidate D', '5 yrs · Bengaluru', 'Strong'], ['Candidate E', '3 yrs · Pune', 'Strong']]],
          ['Interview', [['Candidate F', 'Thu, 3:00 pm', 'Strong']]],
          ['Offer', [['Candidate G', 'Offer sent', 'Strong']]]] as [string, string[][]][]).map(([stage, people]) => (
          <div key={stage} className="flex min-h-[220px] flex-col gap-2 rounded-md bg-gray-50 p-2 dark:bg-gray-800/60">
            <span className="px-1 font-jakarta text-xs font-semibold text-gray-700 dark:text-gray-300">{stage}</span>
            {people.map(([n, d, band]) => (
              <span key={n} className="flex flex-col gap-0.5 rounded-md border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-gray-900">
                <b className="font-jakarta text-xs font-semibold text-gray-900 dark:text-white">{n}</b>
                <span className="font-jakarta text-[11px] text-gray-500 dark:text-gray-400">{d}</span>
                <span className={`mt-1 self-start rounded px-1.5 py-0.5 font-jakarta text-[11px] font-semibold ${band === 'Strong' ? 'bg-green-50 text-green-800 dark:bg-green-900/30 dark:text-green-300' : band === 'Good' ? 'bg-amber-50 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300' : 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-300'}`}>{band}</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FounderSuite({ live }: { live: SuiteLive }) {
  const id = useId();
  const [tab, setTab] = useState<Tab>('profile');
  const p = PANELS[tab];

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length].id;
    setTab(next);
    (e.currentTarget.querySelector(`[data-tab="${next}"]`) as HTMLElement | null)?.focus();
  };

  return (
    <>
      <div className="mb-4 flex justify-center sm:mb-6">
        <div role="tablist" aria-label="Founder tools" onKeyDown={onKey} className="flex w-full gap-0.5 rounded-lg bg-gray-100 p-1 dark:bg-gray-800 sm:inline-flex sm:w-auto">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" data-tab={t.id} id={`${id}-t-${t.id}`} aria-controls={`${id}-p`} aria-selected={t.id === tab}
              tabIndex={t.id === tab ? 0 : -1} onClick={() => setTab(t.id)}
              className={`h-11 flex-1 rounded-md px-2 font-jakarta text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:h-10 sm:flex-none sm:px-5 sm:text-sm ${
                t.id === tab ? 'bg-white text-gray-900 ring-1 ring-black/5 dark:bg-gray-950 dark:text-white' : 'text-gray-600 dark:text-gray-300'}`}>
              {t.name}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`${id}-p`} aria-labelledby={`${id}-t-${tab}`} key={tab}
        className="home-fade grid items-center gap-10 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900/40 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:p-12">
        <div>
          <p className="font-jakarta text-xs font-semibold text-brand sm:text-[13px]">{p.eyebrow}</p>
          <h3 className="mt-1.5 font-sora text-lg font-bold leading-tight tracking-tight text-gray-900 dark:text-white sm:mt-2 sm:text-[32px]">{p.title}</h3>
          <p className="mt-2 font-jakarta text-[13px] leading-snug text-gray-600 dark:text-gray-300 sm:mt-3 sm:text-base sm:leading-relaxed">{p.lede}</p>
          <ul className="mt-4 space-y-3 sm:mt-6 sm:space-y-4">
            {p.points.map((pt) => (
              <li key={pt.title} className="flex gap-3">
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-gray-200 bg-white text-brand dark:border-gray-700 dark:bg-gray-900 [&>svg]:h-4 [&>svg]:w-4">{pt.icon}</span>
                <span>
                  <b className="block font-jakarta text-sm font-semibold text-gray-900 dark:text-white">{pt.title}</b>
                  <span className="mt-0.5 block font-jakarta text-[13px] leading-relaxed text-gray-600 dark:text-gray-400 max-sm:hidden">{pt.text}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap gap-2.5 sm:mt-7">
            <Link href={p.cta.href} className="inline-flex h-12 items-center justify-center rounded-lg bg-brand px-5 max-sm:flex-1 font-jakarta text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2">{p.cta.label}</Link>
            {p.more && (
              <Link href={p.more.href} className="inline-flex h-12 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 max-sm:flex-1 font-jakarta text-sm font-semibold text-gray-900 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-600 dark:bg-gray-900 dark:text-white">{p.more.label}</Link>
            )}
          </div>
        </div>
        <Mock tab={tab} live={live} />
      </div>
    </>
  );
}
