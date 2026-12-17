import { CompanyMark } from '@/components/ui/DefaultMarks';
import type { ReactNode } from 'react';
import EventCarousel from '@/components/home/EventCarousel';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import Image from 'next/image';
import {
  ArrowRight, BarChart3, Briefcase, CalendarDays, ChevronRight, Code2, GraduationCap, Headphones, Image as ImageIcon, LayoutGrid, Mail, MapPin,
  Megaphone, Mic, Newspaper, Palette, PenLine, Rocket, Search, Star, Users, Video, Wrench, Zap, type LucideIcon,
} from 'lucide-react';
import SectionIcon from '@/components/startups/SectionIcon';
import BrandLogo from '@/components/Logo';
import UpvoteButton from '@/components/tools/UpvoteButton';
import { salaryText } from '@/lib/jobs/format';
import { inrLabel, roundLabel } from '@/lib/funding/format';
import { eventInstant, cleanTimeZone } from '@/lib/events/zoned-time';
import type { HomeData, HomeEvent, HomeJob, HomeTool } from '@/lib/home';
import './home.css';

/* ── Shared pieces ─────────────────────────────────────────────────────────── */

const WRAP = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const SECTION = `${WRAP} pt-9 sm:pt-16`;
const CARD = 'rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const CARD_LINK = `${CARD} transition duration-150 motion-safe:active:scale-[0.98] hover:border-gray-400 dark:hover:border-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand`;
const MUTED = 'text-gray-600 dark:text-gray-400';
const CHIP = 'rounded-md bg-gray-100 px-2 py-0.5 font-jakarta text-xs font-medium text-gray-700 dark:bg-gray-800 dark:text-gray-300';
/* On a phone a set of cards is one row you swipe sideways (the next card peeks in), as in an app; from tablet up it is a grid. */
const SWIPE = 'flex snap-x snap-mandatory gap-3 overflow-x-auto scrollbar-hide -mx-4 px-4 scroll-px-4 pb-1 sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:pb-0';
const SWIPE_ITEM = 'w-[78%] shrink-0 snap-start sm:w-auto';
const BTN_BRAND = 'inline-flex h-12 items-center justify-center rounded-lg bg-brand px-5 font-jakarta text-sm font-semibold text-white transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2';
const BTN_INK = 'inline-flex h-12 items-center justify-center rounded-lg bg-gray-900 px-5 font-jakarta text-sm font-semibold text-white transition-colors hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200';

const num = (n: number) => n.toLocaleString('en-IN');
const titleCase = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/^Pre /, 'Pre-');

function Logo({ src, name, size = 40 }: { src: string | null; name: string; size?: number }) {
  const box = { width: size, height: size };
  return src ? (
    <Image src={src} alt="" width={size} height={size} sizes={`${size}px`} style={box} className="shrink-0 rounded-lg border border-gray-100 bg-white object-contain dark:border-gray-700" />
  ) : (
    <span aria-hidden style={box} className="grid shrink-0 place-items-center rounded-lg bg-gray-100 font-jakarta text-xs font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300"><CompanyMark /></span>
  );
}

/** The centred "see all" link under a section. */
function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <p className="mt-4 text-center sm:mt-5">
      <Link href={href} className="inline-flex h-11 items-center gap-1.5 font-jakarta text-sm font-semibold text-gray-900 underline decoration-brand decoration-2 underline-offset-4 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white">
        {children} <ArrowRight aria-hidden className="h-4 w-4" />
      </Link>
    </p>
  );
}

function CenterHead({ eyebrow, title, sub, id }: { eyebrow: string; title: string; sub?: string; id: string }) {
  return (
    <div className="mx-auto mb-5 max-w-3xl text-center sm:mb-8">
      <p className="mb-1.5 font-jakarta text-xs font-semibold text-brand sm:mb-2.5 sm:text-[13px]">{eyebrow}</p>
      <h2 id={id} className="font-sora text-[22px] font-bold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-[40px]">{title}</h2>
      {sub && <p className={`mt-2 font-jakarta text-[13px] leading-snug sm:mt-3 sm:text-base sm:leading-relaxed ${MUTED}`}>{sub}</p>}
    </div>
  );
}

/* ── Numbers strip ─────────────────────────────────────────────────────────── */

export function StatBand({ stats }: { stats: HomeData['stats'] }) {
  const raised = inrLabel(stats.raisedThisYearPaise);
  // One tile for each of the five parts, each counted live and each a way in. A part with nothing yet is left out.
  const cells = [
    stats.openJobs > 0 && { value: num(stats.openJobs), label: 'Open AI jobs', href: '/jobs' },
    stats.startups > 0 && { value: num(stats.startups), label: 'AI startups', href: '/startups' },
    stats.tools > 0 && { value: num(stats.tools), label: 'AI tools', href: '/tools' },
    stats.upcomingEvents > 0 && { value: num(stats.upcomingEvents), label: 'Upcoming events', href: '/events' },
    raised && { value: raised, label: `Raised in ${stats.year}`, href: '/funding' },
  ].filter(Boolean) as { icon: ReactNode; value: string; label: string; href: string }[];
  if (cells.length < 2) return null;
  // Always a fixed grid, never a sideways scroll. Five tiles on a phone sit as three over two.
  const five = cells.length === 5;
  const cols = five ? 'grid-cols-6 lg:grid-cols-5' : cells.length === 4 ? 'grid-cols-2 sm:grid-cols-4' : cells.length === 3 ? 'grid-cols-3' : 'grid-cols-2';
  return (
    <section aria-labelledby="home-numbers" className={`${WRAP} pt-5 sm:pt-8`}>
      <h2 id="home-numbers" className="sr-only">Udyaibase in numbers</h2>
      {/* One card, split by hairlines (the gaps show the card's grey backing through). */}
      <ul className={`grid gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 dark:border-gray-800 dark:bg-gray-800 ${cols}`}>
        {cells.map((c, i) => (
          <li key={c.label} className={five ? `${i < 3 ? 'col-span-2' : 'col-span-3'} lg:col-span-1` : ''}>
            <Link href={c.href} aria-label={`${c.value} ${c.label}`}
              className="group flex h-full flex-col items-center gap-1 bg-white px-2 py-3.5 text-center transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:bg-gray-900 dark:hover:bg-gray-800/70 sm:px-5 sm:py-5">
              <span className="font-sora text-xl font-bold leading-none tracking-tight text-gray-900 dark:text-white sm:text-[28px]">{c.value}</span>
              <span className={`block font-jakarta text-[11px] leading-tight sm:text-[13px] ${MUTED}`}>{c.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── One ecosystem ─────────────────────────────────────────────────────────── */

const PEOPLE = [
  { icon: <GraduationCap />, title: 'Students and freshers', text: 'Internships, first jobs and AI events near you' },
  { icon: <Briefcase />, title: 'Job seekers', text: 'Apply to AI jobs and track every application' },
  { icon: <Zap />, title: 'AI enthusiasts', text: 'Explore AI tools, startups, funding and events' },
];
const COMPANIES = [
  { icon: <Rocket />, title: 'AI startups', text: 'Verified profile, funding updates and your story' },
  { icon: <Users />, title: 'Employers', text: 'Post jobs and hire faster with AI screening' },
  { icon: <Mic />, title: 'Event hosts and tool makers', text: 'Sell tickets, check in guests, launch AI tools' },
];
const MODULES = [
  { name: 'Jobs', href: '/jobs', pos: 'left-1/2 top-[12.5%]' },
  { name: 'Startups', href: '/startups', pos: 'left-[85.7%] top-[38.4%]' },
  { name: 'Funding', href: '/funding', pos: 'left-[72%] top-[80.3%]' },
  { name: 'Events', href: '/events', pos: 'left-[28%] top-[80.3%]' },
  { name: 'AI Tools', href: '/tools', pos: 'left-[14.3%] top-[38.4%]' },
];
function Side({ title, nodes, gets }: { title: string; nodes: typeof PEOPLE; gets: string }) {
  return (
    <div className="relative z-10 flex flex-col gap-2.5">
      <h3 className="mb-1 font-jakarta text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{title}</h3>
      {nodes.map((n) => (
        <div key={n.title} className={`${CARD} flex items-center gap-3 px-3 py-2.5 sm:px-3.5 sm:py-3`}>
          <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand/10 text-brand [&>svg]:h-4 [&>svg]:w-4">{n.icon}</span>
          <span><b className="block font-jakarta text-sm font-semibold text-gray-900 dark:text-white">{n.title}</b><span className={`font-jakarta text-xs sm:text-[13px] ${MUTED}`}>{n.text}</span></span>
        </div>
      ))}
      <p className="mt-1 font-jakarta text-[13px] font-semibold text-brand">{gets}</p>
    </div>
  );
}

export function Ecosystem({ stats }: { stats: HomeData['stats'] }) {
  // How much is behind each of the five parts right now. A part with nothing yet shows its name only.
  const live: Record<string, number> = { Jobs: stats.openJobs, Startups: stats.startups, Funding: stats.roundsThisYear, Events: stats.upcomingEvents, 'AI Tools': stats.tools };
  return (
    <section aria-labelledby="home-eco" className={`${SECTION} home-eco cv-auto`}>
      <CenterHead id="home-eco" eyebrow="How it connects" title="One ecosystem. Everyone gains."
        sub="People find jobs, tools, events and stories. Companies find talent, customers and an audience." />

      <div className="relative grid items-center gap-6 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900/40 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] lg:p-10">
        <span aria-hidden className="home-flow absolute left-[12%] right-[12%] top-1/2 h-0.5 max-lg:hidden" />
        {/* Dots travelling from each side into the hub: people and companies meeting in the middle. */}
        <span aria-hidden className="home-pkt home-pkt-l max-lg:hidden" /><span aria-hidden className="home-pkt home-pkt-l home-pkt-2 max-lg:hidden" />
        <span aria-hidden className="home-pkt home-pkt-r max-lg:hidden" /><span aria-hidden className="home-pkt home-pkt-r home-pkt-2 max-lg:hidden" />
        <Side title="For individuals" nodes={PEOPLE} gets="Jobs, tools, events, funding, stories" />
        <div className="relative z-10 mx-auto aspect-square w-full max-w-[300px] sm:max-w-[380px]">
          <svg aria-hidden viewBox="0 0 400 400" className="absolute inset-0 h-full w-full">
            <circle className="home-orbit stroke-brand/40" cx="200" cy="200" r="150" fill="none" strokeWidth="1.5" strokeDasharray="4 8" />
            <circle className="stroke-gray-200 dark:stroke-gray-700" cx="200" cy="200" r="96" fill="none" strokeWidth="1.5" />
          </svg>
          {/* One dot circling the ring, passing each of the five parts in turn. */}
          <span aria-hidden className="home-sat absolute inset-0"><i className="absolute left-1/2 top-[12.5%] block h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand ring-4 ring-brand/15" /></span>
          <div className="home-core absolute left-1/2 top-1/2 flex aspect-square w-[38%] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center gap-0.5 rounded-full bg-gray-900 text-white ring-8 ring-brand/10 dark:bg-black">
            {/* The real logo (mark and name), in its version for dark backgrounds: the hub is dark in both themes. */}
            <BrandLogo forceLight height={56} className="max-sm:!h-11" />
            <span className="font-jakarta text-[11px] text-gray-300">connects it all</span>
          </div>
          <nav aria-label="The five parts of Udyaibase">
            {MODULES.map((m) => (
              <Link key={m.name} href={m.href}
                className={`home-mod absolute ${m.pos} inline-flex h-7 -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-gray-200 bg-white px-2.5 font-jakarta text-[11px] font-semibold after:absolute after:-inset-2 after:content-[''] sm:h-8 sm:px-3 sm:text-xs text-gray-900 transition-colors hover:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:bg-gray-900 dark:text-white`}>
                <span aria-hidden className="home-dot h-1.5 w-1.5 rounded-full bg-brand" />{m.name}
                {live[m.name] > 0 && (
                  <span className="font-medium opacity-60">
                    {num(live[m.name])}
                    {m.name === 'Funding'
                      ? <> {live[m.name] === 1 ? 'round' : 'rounds'}<span className="sr-only"> in {stats.year}</span></>
                      : <span className="sr-only"> {m.name === 'Events' ? 'upcoming' : m.name === 'Jobs' ? 'open' : 'listed'}</span>}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>
        <Side title="For businesses" nodes={COMPANIES} gets="Talent, visibility, customers" />
      </div>
    </section>
  );
}

/* ── Jobs ──────────────────────────────────────────────────────────────────── */

function ago(iso: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (!Number.isFinite(days) || days < 0) return null;
  return days === 0 ? 'Today' : days < 30 ? `${days}d ago` : days < 60 ? '1mo ago' : `${Math.floor(days / 30)}mo ago`;
}

/* One job is one row of a single board, not a card of its own: logo, title, one line of facts, and the pay on the right. */
function JobRow({ job }: { job: HomeJob }) {
  const place = job.workType === 'REMOTE' ? 'Remote' : [job.workType === 'HYBRID' ? 'Hybrid' : null, job.city || job.location].filter(Boolean).join(', ') || 'On-site';
  const pay = job.showSalary ? salaryText(job) : null;
  const level = job.employmentType === 'INTERNSHIP' ? 'Internship' : job.experienceMin === 0 ? 'Fresher OK' : job.experienceMin ? `${job.experienceMin}+ years` : null;
  const open = job.employmentType === 'INTERNSHIP' || job.experienceMin === 0;
  const posted = ago(job.publishedAt);
  return (
    <li>
      <Link href={`/jobs/${job.slug}`} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:hover:bg-gray-800/50 sm:gap-4 sm:px-5 sm:py-4">
        <Logo src={job.logoUrl} name={job.companyName} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <h3 className="font-sora text-[15px] font-semibold leading-snug text-gray-900 transition-colors group-hover:text-brand dark:group-hover:text-brand dark:text-white max-sm:line-clamp-2 sm:truncate sm:text-base">{job.title}</h3>
            {job.isFeatured && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 font-jakarta text-[11px] font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 max-sm:hidden">Featured</span>}
          </span>
          <span className={`mt-0.5 block font-jakarta text-[13px] max-sm:line-clamp-2 sm:truncate ${MUTED}`}>
            {job.isFeatured && <span className="font-medium text-amber-700 dark:text-amber-300 sm:hidden">Featured · </span>}
            {job.companyName} · {place}
            {level && <> · <span className={open ? 'font-medium text-green-700 dark:text-green-400' : ''}>{level}</span></>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <b className={`block font-jakarta text-sm ${pay ? 'font-semibold text-gray-900 dark:text-white' : `font-normal max-sm:hidden ${MUTED}`}`}>{pay ? `${pay}${job.salaryPeriod === 'monthly' ? '' : '/yr'}` : 'Pay not listed'}</b>
          {posted && <span className={`block font-jakarta text-xs ${MUTED}`}>{posted}</span>}
        </span>
        <ArrowRight aria-hidden className="hidden h-4 w-4 shrink-0 text-gray-300 transition-transform group-hover:text-gray-900 motion-safe:group-hover:translate-x-0.5 dark:text-gray-600 dark:group-hover:text-white sm:block" />
      </Link>
    </li>
  );
}

export function Jobs({ jobs, total }: { jobs: HomeJob[]; total: number }) {
  if (!jobs.length) return null;
  const more = total > jobs.length;
  return (
    <section aria-labelledby="home-jobs" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-jobs" eyebrow="Hiring now" title="Latest AI startup jobs" sub="Roles at companies building AI in India. Apply in minutes, no account needed." />
      {/* The jobs and the email sign-up live in one board, so the section reads as a single piece. */}
      <div className={`${CARD} overflow-hidden`}>
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {jobs.map((j) => <JobRow key={j.id} job={j} />)}
        </ul>
        <div className="flex flex-wrap items-center gap-3 border-t border-gray-200 bg-gray-50 px-4 py-3.5 dark:border-gray-800 dark:bg-gray-800/40 sm:gap-4 sm:px-5">
          <span aria-hidden className={`${CARD} grid h-10 w-10 shrink-0 place-items-center text-gray-900 dark:text-white`}><Mail className="h-4 w-4" /></span>
          <div className="min-w-[180px] flex-1">
            <b className="block font-jakarta text-sm font-semibold text-gray-900 dark:text-white">New AI jobs by email</b>
            <span className={`font-jakarta text-xs sm:text-[13px] ${MUTED}`}>One email a week. Stop any time.</span>
          </div>
          <Link href="/jobs" className={`${BTN_INK} !h-11 max-sm:w-full`}>Get job alerts</Link>
        </div>
      </div>
      <p className="mt-4 text-center sm:mt-5">
        <Link href="/jobs" className="inline-flex h-11 items-center gap-1.5 font-jakarta text-sm font-semibold text-gray-900 underline decoration-brand decoration-2 underline-offset-4 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white">
          {more ? `See all ${num(total)} AI jobs` : 'See all AI jobs'} <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </p>
    </section>
  );
}

/* ── Events ────────────────────────────────────────────────────────────────── */

const FORMAT: Record<string, string> = { VIRTUAL: 'Online', HYBRID: 'Hybrid', IN_PERSON: 'In person' };

function eventBits(e: HomeEvent) {
  const start = eventInstant(e.startAt);
  const timeZone = cleanTimeZone(e.timezone);
  const where = e.format === 'VIRTUAL' ? 'Online' : e.city || e.venueName || FORMAT[e.format] || '';
  return {
    month: start.toLocaleDateString('en-US', { month: 'short', timeZone }).toUpperCase(),
    day: start.toLocaleDateString('en-US', { day: 'numeric', timeZone }),
    weekday: start.toLocaleDateString('en-US', { weekday: 'short', timeZone }),
    time: start.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone }),
    where,
    price: e.minPrice == null ? null : e.minPrice === 0 ? 'Free' : `₹${num(Math.round(e.minPrice / 100))}`,
    seats: e.capacity && e.capacity > 0
      ? (e.capacity - e.registrationCount > 0 ? `${num(e.capacity - e.registrationCount)} seats left` : 'Full')
      : e.registrationCount > 0 ? `${num(e.registrationCount)} going` : null,
  };
}


/** One event in the large moving slot. The cover is 16:9, the same shape organizers are asked to upload
    (1920×1080), so a poster shows whole. Under it each fact is said once: what it is, then when and where
    as a three-part strip, then the price, the seats and the button. */
function FeaturedEvent({ event, first }: { event: HomeEvent; first: boolean }) {
  const b = eventBits(event);
  const cap = event.capacity && event.capacity > 0 ? event.capacity : null;
  const taken = cap ? Math.min(100, Math.round((event.registrationCount / cap) * 100)) : null;
  const facts: [string, string][] = [['Date', `${b.weekday}, ${b.day} ${titleCase(b.month)}`], ['Time', b.time]];
  if (b.where) facts.push(['Place', b.where]);
  return (
    <Link href={`/events/${event.slug}`} className="group flex h-full flex-col bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:bg-gray-900">
      <span className="relative block aspect-[16/9] w-full shrink-0 overflow-hidden bg-gray-900 dark:bg-gray-800">
        {event.coverImageUrl
          ? <Image src={event.coverImageUrl} alt="" fill sizes="(max-width: 1024px) 100vw, 640px" className="object-cover" />
          : (
            /* No poster yet: a plain dark panel with the date set large, so the slot never looks empty. */
            <span aria-hidden className="home-event-blank absolute inset-0 flex flex-col justify-center px-6 text-white sm:px-10">
              <span className="font-jakarta text-[11px] font-semibold uppercase tracking-[0.2em] text-white/60">{b.weekday} · {b.time}</span>
              <span className="mt-2 font-sora text-5xl font-bold leading-none tracking-tight sm:text-7xl">{b.day} <span className="text-white/50">{titleCase(b.month)}</span></span>
            </span>
          )}
        <span className="absolute left-3 top-3 inline-flex h-6 items-center gap-1.5 rounded-md bg-white px-2 font-jakarta text-[11px] font-semibold text-gray-900 sm:left-4 sm:top-4">
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${first ? 'bg-brand' : 'bg-gray-400'}`} />{first ? 'Next up' : 'Coming up'}
        </span>
      </span>
      <span className="flex flex-1 flex-col">
        <span className="block px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
          <span className="block font-jakarta text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{titleCase(event.category)}</span>
          <h3 className="mt-1.5 line-clamp-2 font-sora text-xl font-bold leading-tight tracking-tight text-gray-900 transition-colors group-hover:text-brand dark:group-hover:text-brand dark:text-white sm:text-2xl">{event.title}</h3>
        </span>
        <span className={`grid divide-x divide-gray-100 border-y border-gray-100 dark:divide-gray-800 dark:border-gray-800 ${facts.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {facts.map(([label, value]) => (
            <span key={label} className="min-w-0 px-4 py-3 sm:px-6">
              <span className={`block font-jakarta text-[10px] font-semibold uppercase tracking-[0.12em] ${MUTED}`}>{label}</span>
              <span className="mt-0.5 block truncate font-jakarta text-[13px] font-semibold text-gray-900 dark:text-white sm:text-sm">{value}</span>
            </span>
          ))}
        </span>
        <span className="mt-auto flex items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2 font-jakarta text-xs">
              {b.price && <b className="font-sora text-base font-bold text-gray-900 dark:text-white">{b.price}</b>}
              {b.seats && <span className={`truncate ${MUTED}`}>{b.seats}</span>}
            </span>
            {taken != null && (
              <span role="img" aria-label={`${num(event.registrationCount)} of ${num(cap as number)} seats taken`} className="mt-2 block h-1 max-w-[180px] overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                <i style={{ width: `${taken}%` }} className="block h-full rounded-full bg-gray-900 dark:bg-white" />
              </span>
            )}
          </span>
          <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-brand px-5 font-jakarta text-[13px] font-semibold text-white transition-opacity group-hover:opacity-90">
            Register <ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
          </span>
        </span>
      </span>
    </Link>
  );
}

/** A later event as one line of the list: date tile, what and where, then price and seats on the right. */
function EventRow({ event }: { event: HomeEvent }) {
  const b = eventBits(event);
  return (
    <li>
      <Link href={`/events/${event.slug}`} className="group flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:hover:bg-gray-800/50 sm:px-5">
        <span className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-lg bg-gray-900 leading-none text-white dark:bg-gray-800">
          <span className="font-jakarta text-[9px] font-semibold tracking-widest text-white/70">{b.month}</span>
          <b className="mt-1 font-sora text-base font-bold">{b.day}</b>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-jakarta text-[10px] font-bold uppercase tracking-wider text-brand sm:text-[11px]">{titleCase(event.category)}</span>
          <h3 className="truncate font-sora text-[15px] font-semibold leading-snug text-gray-900 transition-colors group-hover:text-brand dark:group-hover:text-brand dark:text-white">{event.title}</h3>
          <span className={`block truncate font-jakarta text-xs ${MUTED}`}>{b.where ? `${b.where} · ` : ''}{b.weekday}, {b.time}</span>
        </span>
        <span className="shrink-0 text-right">
          {b.price && <b className="block font-jakarta text-sm font-semibold text-gray-900 dark:text-white">{b.price}</b>}
          {b.seats && <span className={`block font-jakarta text-xs ${MUTED}`}>{b.seats}</span>}
        </span>
      </Link>
    </li>
  );
}

export function Events({ events }: { events: HomeEvent[] }) {
  // The large slot shows the first three events one at a time; the list beside it carries the ones after.
  const next = events[0];
  const lead = events.slice(0, 3);
  const later = events.slice(3, 8);
  const host = (
    <Link href="/organizer/signup" className="group flex min-h-[44px] items-center justify-center gap-1.5 bg-gray-50 px-4 py-3 text-center font-jakarta text-[13px] text-gray-600 transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:bg-gray-800/40 dark:text-gray-300 dark:hover:bg-gray-800">
      {next ? 'Running an AI event?' : 'No events yet. Host the first one.'} <span className="font-semibold text-brand">List it free on Udyaibase <span aria-hidden>→</span></span>
    </Link>
  );
  return (
    <section aria-labelledby="home-events" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-events" eyebrow="Happening soon" title="Upcoming AI events" sub="Meetups, workshops and hackathons. Register in one step; your QR ticket comes by email." />
      {next ? (
        /* The moving large slot and the list share one card: stacked on phones, side by side with a line between on desktop. */
        <div className={`${CARD} grid overflow-hidden lg:grid-cols-2`}>
          <div className="min-w-0 overflow-hidden">
            <EventCarousel label="Upcoming AI events">
              {lead.map((e, i) => <FeaturedEvent key={e.id} event={e} first={i === 0} />)}
            </EventCarousel>
          </div>
          <div className="flex min-w-0 flex-col border-t border-gray-200 dark:border-gray-800 lg:border-l lg:border-t-0">
            <ul className="flex-1 divide-y divide-gray-100 dark:divide-gray-800 lg:grid lg:auto-rows-fr [&>li>a]:h-full">
              {later.map((e) => <EventRow key={e.id} event={e} />)}
              {later.length === 0 && <li className={`px-5 py-8 text-center font-jakarta text-[13px] ${MUTED}`}>More events will show here as they are announced.</li>}
            </ul>
            <div className="border-t border-gray-100 dark:border-gray-800">{host}</div>
          </div>
        </div>
      ) : <div className={`${CARD} overflow-hidden`}>{host}</div>}
      {next && (
        <p className="mt-4 text-center sm:mt-5">
          <Link href="/events" className="inline-flex h-11 items-center gap-1.5 font-jakarta text-sm font-semibold text-gray-900 underline decoration-brand decoration-2 underline-offset-4 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white">
            See all AI events <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </p>
      )}
    </section>
  );
}

/* ── Tools ─────────────────────────────────────────────────────────────────── */

const PRICING: Record<string, string> = { FREE: 'Free', FREEMIUM: 'Free plan', PAID: 'Paid', ENTERPRISE: 'Enterprise', OPEN_SOURCE: 'Open source' };

function ToolCard({ tool, className = '' }: { tool: HomeTool; className?: string }) {
  return (
    <li className={className}>
      <Link href={`/tools/${tool.slug}`} className={`${CARD_LINK} flex h-full flex-col gap-2.5 p-4 sm:!rounded-none sm:!border-0 sm:p-5 sm:hover:bg-gray-50 sm:dark:hover:bg-gray-800/50 sm:focus-visible:ring-inset`}>
        <span className="flex items-center justify-between">
          <Logo src={tool.logoUrl} name={tool.name} size={44} />
          {tool.reviewCount > 0 && tool.avgRating > 0 && (
            <span className="flex items-center gap-1 font-jakarta text-[13px] font-semibold text-gray-900 dark:text-white">
              <Star aria-hidden className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />{tool.avgRating.toFixed(1)}
              <span className="sr-only"> out of 5, from {tool.reviewCount} {tool.reviewCount === 1 ? 'review' : 'reviews'}</span>
            </span>
          )}
        </span>
        <h3 className="font-sora text-[15px] font-semibold text-gray-900 dark:text-white sm:text-base">{tool.name}</h3>
        <p className={`line-clamp-2 font-jakarta text-[13px] leading-relaxed ${MUTED}`}>{tool.tagline}</p>
        <span className={`mt-auto flex items-center justify-between gap-2 border-t border-gray-100 pt-3 font-jakarta text-[13px] dark:border-gray-800 ${MUTED}`}>
          <span className="truncate">{tool.categoryName || 'AI tool'}</span>
          {tool.sponsored
            ? <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">Sponsored</span>
            : PRICING[tool.pricingModel] && <b className="shrink-0 font-medium text-gray-900 dark:text-white">{PRICING[tool.pricingModel]}</b>}
        </span>
      </Link>
    </li>
  );
}

/* A small picture for each category, picked from words in its name. It is decoration only: a category
   whose name matches nothing gets the plain grid icon. */
const CATEGORY_ICONS: [RegExp, LucideIcon][] = [
  [/cod|develop|program/i, Code2], [/support|service|chat/i, Headphones], [/data|analytic/i, BarChart3],
  [/design/i, Palette], [/product|automat|workflow/i, Zap], [/video/i, Video], [/voice|audio|speech|music/i, Mic],
  [/writ|content|copy/i, PenLine], [/image|photo|art/i, ImageIcon], [/market|sales|seo/i, Megaphone], [/search|research/i, Search],
];
const categoryIcon = (name: string): LucideIcon => CATEGORY_ICONS.find(([re]) => re.test(name))?.[1] ?? LayoutGrid;

export function Tools({ tools, categories, total }: { tools: HomeTool[]; categories: HomeData['toolCategories']; total: number }) {
  if (!tools.length) return null;
  const row = 'group/cat flex h-11 shrink-0 items-center gap-2.5 rounded-lg pl-1.5 pr-3 font-jakarta text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:pr-2';
  const tile = 'grid h-8 w-8 shrink-0 place-items-center rounded-md';
  return (
    <section aria-labelledby="home-tools" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-tools" eyebrow="Rated by users" title="Popular AI tools" sub="Pick a task, find the tool. Ratings come from the people who use them." />
      {/* Categories and tools share one card: categories down the left on desktop, across the top on phones. */}
      <div className={`${CARD} grid overflow-hidden lg:grid-cols-[276px_minmax(0,1fr)]`}>
        <nav aria-label="Tool categories" className="flex flex-col border-b border-gray-200 bg-gray-50/70 dark:border-gray-800 dark:bg-gray-950/40 lg:border-b-0 lg:border-r">
          <p className={`px-4 pt-4 font-jakarta text-[11px] font-semibold uppercase tracking-[0.14em] max-lg:hidden ${MUTED}`}>Browse by task</p>
          <ul className="flex gap-1.5 overflow-x-auto p-2 scrollbar-hide lg:flex-col lg:gap-0.5 lg:overflow-visible lg:p-3 lg:pt-2">
            <li>
              <Link href="/tools" aria-current="true" className={`${row} bg-gray-900 text-white dark:bg-white dark:text-gray-900`}>
                <span className={`${tile} bg-white/10 dark:bg-gray-900/10`}><Star aria-hidden className="h-4 w-4 fill-current" /></span>Popular
              </Link>
            </li>
            {categories.map((c) => {
              const Icon = categoryIcon(c.name);
              return (
                <li key={c.slug}>
                  <Link href={`/tools/category/${c.slug}`} className={`${row} text-gray-700 hover:bg-white hover:text-gray-900 dark:text-gray-300 dark:hover:bg-gray-800 dark:hover:text-white max-lg:border max-lg:border-gray-200 max-lg:bg-white max-lg:dark:border-gray-700 max-lg:dark:bg-gray-900`}>
                    <span className={`${tile} border border-gray-200 bg-white text-gray-500 transition-colors group-hover/cat:border-brand/30 group-hover/cat:text-brand dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400`}><Icon aria-hidden className="h-4 w-4" /></span>
                    <span className="truncate">{c.name}</span>
                    <span className="ml-auto flex items-center gap-1 pl-2 max-lg:hidden">
                      <span className="rounded-full bg-gray-200/70 px-2 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-gray-800 dark:text-gray-300">{num(c.count)}<span className="sr-only"> tools</span></span>
                      <ChevronRight aria-hidden className="h-3.5 w-3.5 text-gray-400 opacity-0 transition-opacity group-hover/cat:opacity-100" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link href="/tools" className="mt-auto flex h-12 items-center justify-between border-t border-gray-200 px-4 font-jakarta text-[13px] font-semibold text-gray-900 transition-colors hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:border-gray-800 dark:text-white max-lg:hidden">
            All categories <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
        </nav>
        <div className="min-w-0 max-sm:p-4">
          {/* From tablet up the tools are cells split by thin lines; on phones they stay a swipe row of cards.
              Nine tools fill three rows of three; in the two-across layout the ninth is left out so no cell sits alone. */}
          <ul className={`${SWIPE} sm:grid-cols-2 sm:gap-px sm:bg-gray-100 sm:dark:bg-gray-800 xl:grid-cols-3 sm:max-xl:[&>li:nth-child(9)]:hidden`}>
            {tools.map((t) => <ToolCard key={t.id} tool={t} className={`${SWIPE_ITEM} sm:bg-white sm:dark:bg-gray-900`} />)}
          </ul>
        </div>
      </div>
      <p className="mt-4 text-center sm:mt-5">
        <Link href="/tools" className="inline-flex h-11 items-center gap-1.5 font-jakarta text-sm font-semibold text-gray-900 underline decoration-brand decoration-2 underline-offset-4 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white">
          {total > 0 ? `See all ${num(total)} AI tools` : 'See all AI tools'} <ArrowRight aria-hidden className="h-4 w-4" />
        </Link>
      </p>
    </section>
  );
}

/* ── New launches ──────────────────────────────────────────────────────────── */

const MAKER_STEPS = [
  { title: 'Submit your tool', text: 'Name, link and pricing' },
  { title: 'We review it', text: 'An AI check, then a person' },
  { title: 'Go live', text: 'Ranked by upvotes' },
];

export function Launches({ launches }: { launches: HomeData['launches'] }) {
  const { tools, window: span } = launches;
  if (tools.length < 3) return null;
  return (
    <section aria-labelledby="home-launches" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-launches" eyebrow="Just added" title="New AI tools" sub={`Added this ${span}, ranked by upvotes.`} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)] lg:gap-10">
        <ol className={`${CARD} overflow-hidden`}>
          {tools.map((t, i) => (
            <li key={t.id} className={`flex items-center gap-3 border-gray-100 p-3.5 dark:border-gray-800 sm:gap-4 sm:p-4 ${i > 0 ? 'border-t' : ''} ${i >= 3 ? 'max-sm:hidden' : ''}`}>
              <span aria-hidden className={`hidden w-6 text-center font-jakarta text-sm font-semibold sm:block ${i === 0 ? 'text-brand' : 'text-gray-400'}`}>{i + 1}</span>
              <Logo src={t.logoUrl} name={t.name} size={48} />
              <Link href={`/tools/${t.slug}`} className="group min-w-0 flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                <span className="flex flex-wrap items-center gap-2 font-sora text-[15px] font-semibold text-gray-900 transition-colors group-hover:text-brand dark:group-hover:text-brand dark:text-white">
                  {t.name}{i === 0 && <span className="rounded-full bg-brand px-2 py-0.5 font-jakarta text-[11px] font-semibold text-white">#1 this {span}</span>}
                </span>
                <span className={`line-clamp-1 font-jakarta text-[13px] ${MUTED}`}>{t.tagline}</span>
                <span className="mt-1.5 flex flex-wrap gap-1.5 max-sm:hidden">
                  {t.categoryName && <span className={CHIP}>{t.categoryName}</span>}
                  {PRICING[t.pricingModel] && <span className={CHIP}>{PRICING[t.pricingModel]}</span>}
                </span>
              </Link>
              <UpvoteButton toolSlug={t.slug} initialCount={t.upvoteCount} size="stack" />
            </li>
          ))}
        </ol>
        <aside className="rounded-lg border border-gray-900 bg-gray-900 p-5 text-white dark:border-gray-700 dark:bg-gray-800 sm:p-6">
          <p className="font-jakarta text-[13px] font-semibold text-gray-300">For makers</p>
          <h3 className="mt-2 font-sora text-lg font-bold leading-tight sm:text-xl">Launch your AI tool</h3>
          <p className="mt-2 font-jakarta text-sm leading-relaxed text-gray-300">Reach students, founders and businesses across India.</p>
          <ol className="my-5 space-y-3.5 max-sm:hidden">
            {MAKER_STEPS.map((s, i) => (
              <li key={s.title} className="flex items-start gap-3">
                <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-gray-600 bg-gray-800 font-jakarta text-xs font-semibold">{i + 1}</span>
                <span><b className="block font-jakarta text-sm font-semibold">{s.title}</b><span className="font-jakarta text-[13px] text-gray-300">{s.text}</span></span>
              </li>
            ))}
          </ol>
          <Link href="/submit-tool" className={`${BTN_BRAND} w-full max-sm:mt-4`}>Submit your tool free</Link>
        </aside>
      </div>
      <MoreLink href="/tools/all?sort=newest">See all new AI tools</MoreLink>
    </section>
  );
}

/* ── Startups and funding ──────────────────────────────────────────────────── */

export function StartupsFunding({ data }: { data: HomeData }) {
  const { startups, latestRound, fundingMonths, stats } = data;
  if (!startups.length && !latestRound) return null;
  const peak = Math.max(1, ...fundingMonths.map((m) => m.paise));
  const cell = 'flex flex-col gap-3.5 rounded-lg border border-gray-200 bg-white p-4 sm:gap-4 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-800 dark:bg-gray-900/40 dark:hover:border-gray-600 sm:p-6';
  return (
    <section aria-labelledby="home-startups" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-startups" eyebrow="Building and raising" title="Startups and funding" sub="Who is building, and who is raising." />
      <div className="grid gap-4 lg:grid-cols-2">
        {startups.length > 0 && (
          <Link href="/startups" className={cell}>
            <span><h3 className="font-sora text-base font-semibold text-gray-900 dark:text-white sm:text-lg">AI startups</h3>
              <span className={`font-jakarta text-[13px] ${MUTED}`}>Team, funding and open jobs.</span></span>
            <span className={`${CARD} block`}>
              {startups.map((s, i) => (
                <span key={s.slug} className={`flex items-center gap-3 border-gray-100 px-3.5 py-3 dark:border-gray-800 ${i > 0 ? 'border-t' : ''}`}>
                  <Logo src={s.logoUrl} name={s.name} size={36} />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate font-jakarta text-sm font-semibold text-gray-900 dark:text-white">{s.name}</b>
                    <span className={`block truncate font-jakarta text-xs ${MUTED}`}>{[s.category, s.openJobs > 0 ? 'Hiring' : s.city].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className={`${CHIP} shrink-0`}>{titleCase(s.stage)}</span>
                </span>
              ))}
            </span>
            <span className="mt-auto font-jakarta text-sm font-semibold text-gray-900 dark:text-white">Browse startups <span aria-hidden>→</span></span>
          </Link>
        )}
        {latestRound && (
          <Link href="/funding" className={cell}>
            <span><h3 className="font-sora text-base font-semibold text-gray-900 dark:text-white sm:text-lg">Funding</h3>
              <span className={`font-jakarta text-[13px] ${MUTED}`}>Added as rounds are announced.</span></span>
            <span className={`${CARD} block p-4 sm:p-5`}>
              <span className="block font-jakarta text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Latest round</span>
              <b className="mt-1 block font-sora text-[26px] font-bold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-[32px]">{inrLabel(latestRound.paise)}</b>
              <span className={`block font-jakarta text-[13px] ${MUTED}`}>
                {latestRound.startupName} · {roundLabel(latestRound.roundType)} · {new Date(latestRound.announcedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}
              </span>
              {fundingMonths.length > 0 && (
                <>
                  <span aria-hidden className="mt-4 flex h-16 items-end gap-1.5">
                    {fundingMonths.map((m, i) => (
                      <i key={m.label} title={`${m.label}: ${inrLabel(m.paise) ?? 'none recorded'}`} style={{ height: `${Math.max(4, Math.round((m.paise / peak) * 100))}%` }}
                        className={`flex-1 rounded-sm ${m.paise === peak ? 'bg-brand' : 'bg-gray-200 dark:bg-gray-700'}`} />
                    ))}
                  </span>
                  <span className={`mt-1.5 flex justify-between font-jakarta text-[11px] ${MUTED}`}><span>{fundingMonths[0].label}</span><span>Raised each month</span><span>{fundingMonths[fundingMonths.length - 1].label}</span></span>
                </>
              )}
            </span>
            <span className="mt-auto font-jakarta text-sm font-semibold text-gray-900 dark:text-white">Funding tracker <span aria-hidden>→</span></span>
          </Link>
        )}
      </div>
    </section>
  );
}

/* ── Stories ───────────────────────────────────────────────────────────────── */

export function Stories({ stories }: { stories: HomeData['stories'] }) {
  if (!stories.length) return null;
  const shown = stories.slice(0, 6);
  return (
    <section aria-labelledby="home-stories" className={`${SECTION} cv-auto`}>
      <CenterHead id="home-stories" eyebrow="From the founders" title="Founder stories" sub="How Indian AI companies are built." />
      {/* One card holds up to six stories as compact cells split by thin lines: three across on wide screens, two on
          laptops and tablets, one under another on phones (the first four there). Each cell is a small picture beside the text. */}
      <div className={`${CARD} overflow-hidden`}>
        <ul className="-mb-px -mr-px grid md:grid-cols-2 xl:grid-cols-3">
          {shown.map((s, i) => (
            <li key={s.slug} className={`border-b border-r border-gray-100 dark:border-gray-800 ${i > 3 ? 'max-sm:hidden' : ''}`}>
              <Link href={`/stories/${s.slug}`} className="group flex h-full items-start gap-3 p-2.5 transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand dark:hover:bg-gray-800/50 sm:gap-3.5 sm:p-3">
                <span className="relative block aspect-[3/2] w-[132px] shrink-0 overflow-hidden rounded-md bg-gray-100 dark:bg-gray-800 lg:w-[180px]">
                  {s.image ? (
                    <Image src={s.image} alt="" fill sizes="(max-width: 1024px) 132px, 180px" className="object-cover" />
                  ) : (
                    <span aria-hidden className="absolute inset-0 grid place-items-center text-gray-300 dark:text-gray-600"><Newspaper className="h-7 w-7" /></span>
                  )}
                </span>
                <span className="min-w-0 flex-1 py-0.5 pr-1.5">
                  <span className="block truncate font-jakarta text-[11px] font-medium sm:text-xs">
                    <span className="text-brand">{s.kicker}</span>
                    {s.readTimeMinutes ? <span className={MUTED}> · {s.readTimeMinutes} min read</span> : null}
                  </span>
                  <h3 className="mt-1 line-clamp-2 font-sora text-[15px] font-semibold leading-snug text-gray-900 transition-colors group-hover:text-brand dark:group-hover:text-brand dark:text-white">{s.title}</h3>
                  {s.excerpt && <p className={`mt-1 line-clamp-2 font-jakarta text-[13px] leading-snug sm:line-clamp-3 ${MUTED}`}>{s.excerpt}</p>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <MoreLink href="/stories">See all founder stories</MoreLink>
    </section>
  );
}

/* ── Closing banner ────────────────────────────────────────────────────────── */

export function Closing({ openJobs, startups }: { openJobs: number; startups: number }) {
  const paths = [
    {
      icon: <Briefcase />, who: 'Looking for work', title: 'Find your AI job',
      text: openJobs > 0 ? `${num(openJobs)} open AI ${openJobs === 1 ? 'job' : 'jobs'}. Apply without an account.` : 'Apply to AI jobs without an account.',
      cta: 'Find AI jobs', href: '/jobs', brand: false,
    },
    {
      icon: <Rocket />, who: 'Building a company', title: 'Put your startup on the map',
      text: startups > 0 ? `Join ${num(startups)} AI ${startups === 1 ? 'startup' : 'startups'} with a free page.` : 'Get a free page for your AI startup.',
      cta: 'List your startup', href: '/submit-startup', brand: true,
    },
  ];
  return (
    <section aria-labelledby="home-close" className={`${SECTION} pb-10 sm:pb-16`}>
      <div className="relative isolate overflow-hidden rounded-lg bg-gray-900 p-5 text-white dark:bg-gray-800 sm:p-10 lg:p-12">
        <span aria-hidden className="home-close-tex absolute inset-0 -z-10" />
        <div className="text-center">
          <h2 id="home-close" className="font-sora text-[22px] font-bold leading-tight tracking-tight sm:text-[32px]">Join India&apos;s AI ecosystem<span className="text-brand">.</span></h2>
          <p className="mx-auto mt-2 max-w-xl font-jakarta text-[13px] leading-relaxed text-gray-300 sm:text-base">Free to start. No card needed.</p>
        </div>
        <ul className="mt-5 grid gap-3 sm:mt-8 sm:grid-cols-2 sm:gap-4">
          {paths.map((p) => (
            <li key={p.cta} className="flex flex-col rounded-lg border border-gray-700 bg-gray-800 p-4 dark:bg-gray-900 sm:p-6">
              <span className="flex items-center gap-2.5">
                <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg [&>svg]:h-4 [&>svg]:w-4 ${p.brand ? 'bg-brand text-white' : 'bg-white text-gray-900'}`}>{p.icon}</span>
                <span className="font-jakarta text-xs font-medium text-gray-400">{p.who}</span>
              </span>
              <b className="mt-3 block font-sora text-base font-bold leading-snug sm:text-xl">{p.title}</b>
              <span className="mt-1 block font-jakarta text-[13px] leading-relaxed text-gray-300 sm:text-sm">{p.text}</span>
              <Link href={p.href} className={`mt-4 inline-flex h-12 items-center justify-center gap-1.5 rounded-lg px-5 font-jakarta text-sm font-semibold transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-gray-900 motion-safe:active:scale-[0.98] sm:mt-5 ${p.brand ? 'bg-brand text-white' : 'bg-white text-gray-900'}`}>
                {p.cta} <ArrowRight aria-hidden className="h-4 w-4" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
