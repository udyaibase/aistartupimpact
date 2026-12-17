'use client';

import { eventPriceLabel } from '@/lib/events/price-label';
import { cleanTimeZone, eventInstant } from '@/lib/events/zoned-time';
import BookmarkButton from '@/components/BookmarkButton';
import { useState, useEffect } from 'react';
import IntentLink from '@/components/IntentLink';
import { MapPin, Video, Users, Clock, ExternalLink, BadgeCheck, Loader2 } from 'lucide-react';

const PAGE_SIZE = 15;

interface Event {
  id: string;
  title: string;
  slug: string;
  subtitle?: string;
  category: string;
  format: string;
  startAt: string;
  endAt: string;
  venueName?: string;
  /** The city only: the street address is for people who have registered. */
  city?: string;
  coverImageUrl?: string;
  registrationCount: number;
  capacity?: number;
  timezone: string;
  organizerName?: string;
  /** Set only while the tagged startup is verified. */
  hostStartupName?: string | null;
  organizerAvatar?: string;
  sourceUrl?: string;
  minPricePaise?: number | null;
  maxPricePaise?: number | null;
  sourceName?: string;
  /** Paid placement (Event Boost or Pro). */
  featured?: boolean;
}

function formatCategory(cat: string) {
  return cat.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

// Dates and times on a card are in the event's own time zone, the same as on the event's page.
function formatDate(dateStr: string, timeZone: string): string {
  return eventInstant(dateStr).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: cleanTimeZone(timeZone) });
}

function formatTime(dateStr: string, timeZone: string): string {
  return eventInstant(dateStr).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: cleanTimeZone(timeZone) });
}

/** Whole calendar days from `from` to `to` in the viewer's timezone (11th 11pm → 12th 1am is 1 day). */
function calendarDaysBetween(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / 86_400_000);
}

/**
 * "Live Now", "In 3h", "Today" or "Tomorrow", by calendar day in the viewer's timezone. It used to count 24-hour
 * blocks, so an event at 1am two days away (36 hours) showed as "Tomorrow".
 */
export function getRelativeLabel(dateStr: string, now: Date): string {
  const d = eventInstant(dateStr);
  const diffMs = d.getTime() - now.getTime();
  if (diffMs <= 0) return diffMs > -3 * 60 * 60 * 1000 ? 'Live Now' : '';
  const days = calendarDaysBetween(now, d);
  if (days === 0) {
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    return hours >= 1 ? `In ${hours}h` : 'Today';
  }
  return days === 1 ? 'Tomorrow' : '';
}

/**
 * The current time, only in the browser: the list HTML is cached on the server (UTC, built minutes earlier), so
 * labels are worked out after the page loads, in the viewer's timezone, and kept fresh every minute.
 */
function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** What a card needs to know about one event, worked out once for both layouts. */
function useCardFacts(event: Event, now: Date | null) {
  const zone = cleanTimeZone(event.timezone);
  const start = eventInstant(event.startAt);
  const isFull = event.capacity ? event.registrationCount >= event.capacity : false;
  const fewSpots = event.capacity ? (event.capacity - event.registrationCount) <= 10 && !isFull : false;
  const isExternal = !!event.sourceUrl;
  const city = event.city || '';
  return {
    isFull,
    fewSpots,
    isExternal,
    relLabel: now ? getRelativeLabel(event.startAt, now) : '',
    month: start.toLocaleDateString('en-US', { month: 'short', timeZone: zone }),
    day: start.toLocaleDateString('en-US', { day: 'numeric', timeZone: zone }),
    // Where it happens, said once: the old card said "In Person" in the info line and again as a chip.
    place: event.format === 'VIRTUAL' ? 'Online' : event.format === 'HYBRID' ? `${city ? `${city} · ` : ''}Hybrid` : city || 'In person',
    organizer: isExternal
      ? (event.subtitle?.startsWith('Hosted by ') ? event.subtitle.replace('Hosted by ', '') : null)
      : event.hostStartupName || event.organizerName,
    // The real price. An event listed from another site has its price there, so nothing is claimed.
    price: isExternal ? null : eventPriceLabel([event.minPricePaise, event.maxPricePaise]),
    status: isExternal ? 'External event' : isFull ? 'No spots left' : event.capacity ? `${event.capacity - event.registrationCount} spots left` : 'Open registration',
  };
}

/** The cover picture with the date on it. With no picture (or one that fails to load) the date fills the space. */
function EventCover({ event, month, day, className }: { event: Event; month: string; day: string; className: string }) {
  const [broken, setBroken] = useState(false);
  const hasCover = !!event.coverImageUrl && !broken;
  return (
    <div className={`relative shrink-0 overflow-hidden bg-gray-100 dark:bg-gray-800 ${className}`}>
      {hasCover ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={event.coverImageUrl}
            alt={`${event.title} cover image`}
            className="absolute inset-0 h-full w-full object-cover"
            loading="lazy"
            onError={() => setBroken(true)}
          />
          {/* A small calendar leaf: a red month strip over a white day. The solid strip and the dark outline keep it
              readable on any poster, light or busy. A plain white badge was lost on white posters. */}
          <div className="absolute left-2 top-2 w-11 overflow-hidden rounded-lg bg-white text-center shadow-md ring-1 ring-black/15 dark:ring-white/20">
            <span className="block bg-brand py-[3px] text-[10px] font-bold font-jakarta uppercase leading-none tracking-wide text-white">{month}</span>
            <span className="block py-1 text-lg font-sora font-extrabold leading-none text-gray-900">{day}</span>
          </div>
        </>
      ) : (
        // No picture: a large calendar leaf on a quiet dotted ground, the same shape as the small badge, so the space
        // reads as a designed graphic and not as a missing image. Grey and the brand red only.
        <div
          className="absolute inset-0 flex items-center justify-center text-gray-300 dark:text-gray-700"
          style={{ backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)', backgroundSize: '14px 14px' }}
        >
          <div className="w-[76px] overflow-hidden rounded-xl bg-white dark:bg-gray-900 text-center shadow-md ring-1 ring-black/10 dark:ring-white/15 sm:w-[88px]">
            <span className="block bg-brand py-1.5 text-[11px] font-bold font-jakarta uppercase leading-none tracking-wider text-white">{month}</span>
            <span className="block pt-2 text-3xl font-sora font-extrabold leading-none text-navy dark:text-white sm:text-4xl">{day}</span>
            <span className="block pb-2 pt-1 text-[10px] font-semibold font-jakarta uppercase leading-none tracking-wide text-gray-400 dark:text-gray-500">
              {eventInstant(event.startAt).toLocaleDateString('en-US', { weekday: 'short', timeZone: cleanTimeZone(event.timezone) })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

const CHIP = 'text-[11px] font-jakarta px-2 py-0.5 rounded-md whitespace-nowrap';
const BTN_DARK = 'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold font-jakarta transition-colors';
const BTN_LIGHT = 'inline-flex items-center justify-center px-4 py-2 rounded-md border border-gray-200 dark:border-gray-700 text-sm font-semibold font-jakarta text-gray-700 dark:text-gray-300 group-hover:bg-gray-50 dark:group-hover:bg-gray-800 transition-colors';

function EventCard({ event, now }: { event: Event; now: Date | null }) {
  const f = useCardFacts(event, now);

  const chips = (
    <>
      {/* One quiet style for every kind of event: a colour per kind made the list look like a rainbow. */}
      <span className={`${CHIP} font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300`}>{formatCategory(event.category)}</span>
      {f.relLabel && (
        <span className={`${CHIP} font-bold ${f.relLabel === 'Live Now' ? 'bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400' : 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'}`}>
          {f.relLabel}
        </span>
      )}
      {f.isFull && <span className={`${CHIP} font-semibold bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400`}>Sold Out</span>}
      {f.fewSpots && <span className={`${CHIP} font-semibold bg-orange-100 dark:bg-orange-900/20 text-orange-600 dark:text-orange-400`}>Few Spots Left</span>}
    </>
  );

  const heading = (
    <>
      <span className="block font-sora font-bold text-sm sm:text-base text-navy dark:text-white group-hover:text-brand transition-colors line-clamp-2">
        {event.title}
      </span>
      {(f.organizer || f.isExternal) && (
        <p className="text-xs text-gray-500 dark:text-gray-400 font-jakarta mt-0.5 truncate">
          {f.organizer ? `By ${f.organizer}` : ''}
          {event.hostStartupName && <BadgeCheck className="inline w-3.5 h-3.5 ml-1 -mt-0.5 text-blue-600" aria-label="Verified startup" />}
          {f.isExternal && event.sourceName ? <span className="text-gray-400 dark:text-gray-500">{f.organizer ? ' · ' : ''}via {event.sourceName}</span> : ''}
        </p>
      )}
    </>
  );

  const when = (
    <span className="inline-flex items-center gap-1">
      <Clock className="w-3.5 h-3.5 shrink-0" />
      {formatDate(event.startAt, event.timezone)} · {formatTime(event.startAt, event.timezone)}
    </span>
  );
  const where = (
    <span className="inline-flex items-center gap-1 min-w-0">
      {event.format === 'VIRTUAL' ? <Video className="w-3.5 h-3.5 shrink-0" /> : <MapPin className="w-3.5 h-3.5 shrink-0" />}
      <span className="truncate">{f.place}</span>
    </span>
  );
  const going = event.registrationCount > 0 ? (
    <span className="inline-flex items-center gap-1">
      <Users className="w-3.5 h-3.5 shrink-0" />
      {event.registrationCount} registered
    </span>
  ) : null;

  const register = f.isExternal ? (
    <span
      role="button"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); window.open(event.sourceUrl!, '_blank', 'noopener'); }}
      className={`${BTN_DARK} hover:bg-gray-800 dark:hover:bg-gray-100 cursor-pointer`}
    >
      Register on {event.sourceName || 'Source'} <ExternalLink className="w-3.5 h-3.5" />
    </span>
  ) : (
    <span className={`${BTN_DARK} group-hover:bg-gray-800 dark:group-hover:bg-gray-100`}>
      Register <ExternalLink className="w-3.5 h-3.5" />
    </span>
  );

  // Save sits in the top right corner. Plain until saved, then tinted.
  // On a phone the card has its picture on top, so there the icon keeps its solid background to stay readable.
  const save = (
    <div className="absolute right-3.5 top-3.5 sm:right-2.5 sm:top-2.5 z-[1] sm:[&_.btn-icon:not(.btn-icon-active)]:border-transparent sm:[&_.btn-icon:not(.btn-icon-active)]:bg-transparent">
      <BookmarkButton type="event" itemId={event.slug} itemName={event.title} size="sm" />
    </div>
  );

  // The ticket layout, for every event: picture, details, then price and Register in their own column.
  // A featured event (paid placement) carries the "Featured" chip.
  return (
    <IntentLink href={`/events/${event.slug}`} data-event-card={event.featured ? 'featured' : 'listing'} className="relative block card overflow-hidden hover:border-gray-300 dark:hover:border-gray-600 transition-colors group cursor-pointer">
      {save}
      <div className="flex flex-col sm:flex-row">
        {/* The picture sits in its own rounded container, with a little room around it, so it reads as a framed poster. */}
        {/* On a phone, and on wide screens, the box is 16:9, the usual poster shape, so a poster is shown whole and not cropped. */}
        <div className="flex shrink-0 p-1.5 pb-0 sm:pb-1.5 sm:pr-0">
          <EventCover event={event} month={f.month} day={f.day} className="aspect-video w-full rounded-lg border border-gray-200/70 dark:border-gray-700 sm:aspect-auto sm:w-[180px] lg:w-[292px] sm:self-stretch sm:min-h-[164px]" />
        </div>

        <div className="flex-1 min-w-0 p-4 sm:py-5">
          <div className="flex flex-wrap items-center gap-1.5 pr-9 sm:pr-0">
            {event.featured && <span className={`${CHIP} font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300`}>Featured</span>}
            {chips}
          </div>
          <div className="mt-2">{heading}</div>
          <div className="mt-2.5 flex flex-col gap-1 text-xs text-gray-500 dark:text-gray-400 font-jakarta">
            {when}
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">{where}{going}</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-dashed border-gray-200 dark:border-gray-700 px-4 py-3 sm:w-[190px] sm:shrink-0 sm:flex-col sm:items-stretch sm:justify-end sm:gap-2 sm:border-l sm:border-t-0 sm:p-4">
          <div className="min-w-0">
            {f.price && (
              <p className={`font-sora font-bold text-base sm:text-lg leading-tight ${f.price.free ? 'text-green-700 dark:text-green-400' : 'text-navy dark:text-white'}`}>
                {f.price.label}
              </p>
            )}
            <p className="text-[11px] text-gray-400 dark:text-gray-500 font-jakarta">{f.status}</p>
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            {register}
            <span className={`${BTN_LIGHT} hidden sm:inline-flex`}>View details</span>
          </div>
        </div>
      </div>
    </IntentLink>
  );
}

interface EventListClientProps {
  /** The events loaded so far. */
  events: Event[];
  /** How many match in all. */
  total: number;
  /** Fetches the next batch. */
  onLoadMore: () => void;
  loadingMore?: boolean;
  /** The last "Show more" failed. */
  failed?: boolean;
}

export default function EventListClient({ events, total, onLoadMore, loadingMore = false, failed = false }: EventListClientProps) {
  const now = useNow();
  const hasMore = events.length < total;

  return (
    <>
      <div className="space-y-3">
        {events.map((event) => (
          <EventCard key={event.id} event={event} now={now} />
        ))}
      </div>

      {hasMore && (
        <div className="text-center mt-6">
          <button
            onClick={onLoadMore}
            disabled={loadingMore}
            className="inline-flex items-center gap-2 px-8 py-3 rounded-lg border border-gray-200 dark:border-gray-700 text-sm font-semibold font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-60"
          >
            {loadingMore && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            {failed ? "Couldn't load more. Try again" : 'Show more events'}
          </button>
          <p className="text-xs text-gray-400 font-jakarta mt-2">
            Showing {events.length} of {total} events
          </p>
        </div>
      )}

      {!hasMore && events.length > PAGE_SIZE && (
        <p className="text-center text-xs text-gray-400 font-jakarta mt-6">
          Showing all {events.length} events
        </p>
      )}
    </>
  );
}
