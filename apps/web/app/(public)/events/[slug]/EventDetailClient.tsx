"use client";

import { CompanyMark, PersonMark } from '@/components/ui/DefaultMarks';
import { eventInstant } from '@/lib/events/zoned-time';
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { useUser } from "@/components/UserProvider";
import { SignupCard, signupOfferDue } from "@/components/auth/BrowseSignupPrompt";
import { eventPriceLabel } from '@/lib/events/price-label';
import Link from "next/link";
import Image from "next/image";
import ScheduleView from "@/components/events/ScheduleView";
import {
  Calendar,
  CalendarPlus,
  Clock,
  MapPin,
  Video,
  Users,
  Lock,
  Check,
  Globe,
  ExternalLink,
  BadgeCheck,
} from "lucide-react";
import { buildIcs, downloadIcs } from "@/lib/events/ics";
import RegistrationModal from "./RegistrationModal";
import HostActions from "./HostActions";
import ShareMenu from "@/components/shared/ShareMenu";
import BookmarkButton from "@/components/BookmarkButton";
import ReportButton from "@/components/shared/ReportButton";
import { EVENT_REPORT_REASONS } from "@/lib/events/report-reasons";
import { descriptionHtml, descriptionText } from "@/lib/events/description";

interface Event {
  id: string;
  slug: string;
  /** PUBLISHED, or COMPLETED / POSTPONED / CANCELLED (the page stays up so old links still explain what happened). */
  status?: string;
  shortCode?: string;
  title: string;
  subtitle?: string;
  category: string;
  format: string;
  startAt: string;
  endAt: string;
  timezone: string;
  venueName?: string;
  /** The city only: the street address is for people who have registered. */
  city?: string;
  revealLinkAfterRegistration: boolean;
  coverImageUrl?: string;
  galleryImageUrls: string[];
  description?: any;
  /** Written by the host; each is shown only when it has something in it. */
  highlights?: string[] | null;
  audience?: string[] | null;
  faqs?: { q: string; a: string }[] | null;
  sourceUrl?: string;
  sourceName?: string;
  capacity?: number;
  registrationCount: number;
  registrationDeadline?: string;
  approvalRequired: boolean;
  organizerName?: string;
  organizerVerified?: boolean;
  /** Set only while the tagged startup is verified. */
  hostStartupName?: string | null;
  hostStartupSlug?: string | null;
  organizerAvatar?: string;
}

interface Speaker {
  id: string;
  name: string;
  title?: string;
  company?: string;
  headshotUrl?: string;
  bio?: string;
  talkTitle?: string;
}

interface AgendaItem {
  id: string;
  dayNumber: number;
  startTime: string;
  endTime: string;
  title: string;
  description?: string;
  speakerName?: string;
  track?: string | null;
  recordingUrl?: string | null;
  slidesUrl?: string | null;
}

interface EventTag {
  name: string;
  canonicalName: string;
}

interface TicketTier {
  id: string;
  name: string;
  priceCents: number;
  quantity?: number;
  soldCount: number;
  tierType: string;
  description?: string;
}

interface CustomQuestion {
  id: string;
  questionText: string;
  questionType: string;
  options?: string[];
  required: boolean;
}

interface SimilarEvent {
  id: string;
  title: string;
  slug: string;
  category: string;
  format: string;
  startAt: string;
  venueName?: string;
  coverImageUrl?: string;
  registrationCount: number;
}

interface Props {
  event: Event;
  speakers: Speaker[];
  agenda: AgendaItem[];
  tags: EventTag[];
  ticketTiers: TicketTier[];
  customQuestions: CustomQuestion[];
  similarEvents: SimilarEvent[];
  /** First letters of up to four people going (letters only: no names or photos are sent to the browser). */
  goingInitials?: string[];
  /** After the event: highlights, photos, recordings (rendered on the server). */
  recap?: React.ReactNode;
  sponsors?: React.ReactNode;
}

/** Dates and times in the event's own time zone (never the server's or the visitor's). */
function safeZone(timezone?: string) {
  try { new Intl.DateTimeFormat("en-IN", { timeZone: timezone || "Asia/Kolkata" }); return timezone || "Asia/Kolkata"; } catch { return "Asia/Kolkata"; }
}

function formatDate(dateStr: string, timezone?: string) {
  return new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: safeZone(timezone) }).format(eventInstant(dateStr));
}

function formatTime(dateStr: string, timezone: string) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: safeZone(timezone) }).format(eventInstant(dateStr));
}

function isUpcoming(dateStr: string) {
  return eventInstant(dateStr) > new Date();
}

function isRegistrationOpen(event: Event) {
  if (event.status && event.status !== "PUBLISHED") return false;
  if (!isUpcoming(event.startAt)) return false;
  if (event.registrationDeadline && new Date(event.registrationDeadline) < new Date()) return false;
  if (event.capacity && event.registrationCount >= event.capacity) return false;
  return true;
}

const FORMAT_LABEL: Record<string, string> = { VIRTUAL: "Online", HYBRID: "Hybrid", IN_PERSON: "In person" };

/** "IST" and "8 hours": the zone's short name, and how long the event runs when it is a same-day event. */
function zoneAndLength(event: Event) {
  const start = eventInstant(event.startAt);
  const end = eventInstant(event.endAt);
  const zone = new Intl.DateTimeFormat("en-IN", { timeZoneName: "short", timeZone: safeZone(event.timezone) })
    .formatToParts(start).find((p) => p.type === "timeZoneName")?.value ?? "";
  const mins = Math.round((end.getTime() - start.getTime()) / 60000);
  let length = "";
  if (mins > 0 && mins < 24 * 60) {
    const h = Math.floor(mins / 60), m = mins % 60;
    length = [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} min` : ""].filter(Boolean).join(" ");
  }
  return [zone, length].filter(Boolean).join(" · ");
}

const GOING_TINTS = ["bg-brand/15 text-brand", "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300", "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300", "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300"];
const CARD = "bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-lg";
const H2 = "font-sora font-bold text-base md:text-lg text-navy dark:text-white";
const SUB = "text-[13px] text-gray-500 dark:text-gray-400";

/** One fact about the event: a tinted icon tile, the fact in bold, and a quieter line under it. */
function Fact({ icon: Icon, title, children }: { icon: typeof Calendar; title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 md:gap-3.5 p-3.5 md:p-4">
      <span className="grid w-9 h-9 md:w-10 md:h-10 shrink-0 place-items-center rounded-md bg-brand/10 text-brand"><Icon className="w-[18px] h-[18px] md:w-5 md:h-5" aria-hidden /></span>
      <div className="min-w-0 flex flex-col gap-0.5 font-jakarta">
        <span className="text-sm font-semibold text-gray-900 dark:text-white">{title}</span>
        {children && <span className={SUB}>{children}</span>}
      </div>
    </div>
  );
}

export default function EventDetailClient({
  event,
  speakers,
  agenda,
  tags,
  ticketTiers,
  customQuestions,
  similarEvents,
  goingInitials = [],
  recap,
  sponsors,
}: Props) {
  const [showRegistration, setShowRegistration] = useState(false);

  // A signed-out reader who clicks Register is first offered a free account: the moment they want a ticket is the
  // best moment to ask. The card has a plain way to carry on without one, so nobody is stopped from registering.
  // Signed-in readers, and anyone we are not yet sure about, go straight through. Once per event, three times a visit.
  const { user, loading: userLoading, likelySignedIn } = useUser();
  const [offerAccount, setOfferAccount] = useState(false);
  const shouldOfferAccount = () => !userLoading && !user && likelySignedIn === false && signupOfferDue('ub:register-offered', event.id);
  const onRegister = () => { if (shouldOfferAccount()) setOfferAccount(true); else setShowRegistration(true); };
  const onExternalRegister = (e: MouseEvent) => { if (shouldOfferAccount()) { e.preventDefault(); setOfferAccount(true); } };

  // Desktop: the image card on the left and the right column (registration card plus host card) are kept the same
  // height, whichever is naturally taller. Each side holds one stretchy spacer; a side's own height is its size
  // minus that spacer, and both sides are then given the larger of the two as their minimum height.
  const heroRef = useRef<HTMLDivElement>(null);
  const heroSpacerRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  const asideSpacerRef = useRef<HTMLDivElement>(null);
  const [pairHeight, setPairHeight] = useState(0);
  useEffect(() => {
    const els = [heroRef.current, heroSpacerRef.current, asideRef.current, asideSpacerRef.current];
    if (els.some((el) => !el) || typeof ResizeObserver === "undefined") return;
    const [hero, heroSpacer, aside, asideSpacer] = els as HTMLElement[];
    const measure = () => {
      const own = (box: HTMLElement, spacer: HTMLElement) => box.getBoundingClientRect().height - spacer.getBoundingClientRect().height;
      setPairHeight(Math.ceil(Math.max(own(hero, heroSpacer), own(aside, asideSpacer))));
    };
    const ro = new ResizeObserver(measure);
    for (const el of els) ro.observe(el as HTMLElement);
    return () => ro.disconnect();
  }, []);
  // Without a cover image the left card is only the title, so stretching it to match would leave a big blank: no matching then.
  const pairStyle = { "--pair-h": `${event.coverImageUrl ? pairHeight : 0}px` } as React.CSSProperties;

  const regOpen = isRegistrationOpen(event);
  const spotsLeft = event.capacity ? event.capacity - event.registrationCount : null;
  const isFull = event.capacity ? event.registrationCount >= event.capacity : false;
  const isExternal = !!event.sourceUrl;
  const highlights = Array.isArray(event.highlights) ? event.highlights : [];
  const audience = Array.isArray(event.audience) ? event.audience : [];
  const faqs = Array.isArray(event.faqs) ? event.faqs.filter((f) => f && f.q && f.a) : [];
  const online = event.format === "VIRTUAL";

  const price = eventPriceLabel(ticketTiers.map((t) => t.priceCents));
  const registerLabel = price.free ? "Register for free" : "Get tickets";
  const tierLabel = ticketTiers.length === 1 ? ticketTiers[0].name : ticketTiers.length > 1 ? "Tickets" : "Admission";

  const eventUrl = event.shortCode
    ? `https://udyaibase.com/e/${event.shortCode}`
    : `https://udyaibase.com/events/${event.slug}`;

  const dateLong = formatDate(event.startAt, event.timezone);
  const timeRange = `${formatTime(event.startAt, event.timezone)} – ${formatTime(event.endAt, event.timezone)}`;
  const dateShort = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: safeZone(event.timezone) }).format(eventInstant(event.startAt));
  const place = online ? "Online event" : [event.venueName, event.city].filter(Boolean).join(", ");
  const closes = event.registrationDeadline
    ? eventInstant(event.registrationDeadline).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: safeZone(event.timezone) })
    : null;

  // The city and venue name only: the street address and any meeting link stay with registered attendees.
  const addToCalendar = () => downloadIcs(buildIcs([{
    uid: event.id, title: event.title, start: eventInstant(event.startAt), end: eventInstant(event.endAt),
    location: online ? "Online" : place, url: eventUrl,
  }], event.title), `${event.slug}.ics`);

  // On phones the price and Register button ride at the bottom of the screen; from tablet up they are in the card.
  const showStickyBar = !showRegistration && (isExternal ? true : regOpen);

  const hostName = isExternal
    ? (event.subtitle?.startsWith("Hosted by ") ? event.subtitle.replace("Hosted by ", "") : null)
    : event.organizerName || null;
  const hostAvatar = (size: number) => (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-jakarta text-sm font-bold" style={{ width: size, height: size }}>
      {event.organizerAvatar && !isExternal
        ? <Image src={event.organizerAvatar} alt="" width={size} height={size} sizes={`${size}px`} className="w-full h-full object-cover" />
        : hostName ? hostName.charAt(0).toUpperCase() : <Globe className="w-4 h-4" aria-hidden />}
    </span>
  );
  const hostNote = isExternal
    ? (event.sourceName ? `${hostName ? "via" : "Listed from"} ${event.sourceName}` : null)
    : event.organizerVerified ? "Verified organizer" : null;
  const showHost = !!(hostName || (isExternal && event.sourceName));
  // Contact and Follow are for events hosted here that are still live; imported events have no host on Udyaibase.
  const canReachHost = !isExternal && !!hostName && event.status !== "CANCELLED";

  const registerButton = (tall: boolean) => {
    const size = tall ? "h-12 text-[15px]" : "h-12 text-[15px]";
    if (isExternal) {
      return (
        <a href={event.sourceUrl} onClick={onExternalRegister} target="_blank" rel="noopener noreferrer" className={`flex w-full items-center justify-center gap-2 rounded-md bg-brand hover:bg-brand-600 text-white font-semibold font-jakarta transition-colors ${size}`}>
          Register on {event.sourceName || "Source"} <ExternalLink className="w-4 h-4" aria-hidden />
        </a>
      );
    }
    if (regOpen) {
      return (
        <button type="button" onClick={onRegister} className={`w-full rounded-md bg-brand hover:bg-brand-600 text-white font-semibold font-jakarta transition-colors ${size}`}>
          {registerLabel}
        </button>
      );
    }
    return <button type="button" disabled className={`w-full rounded-md bg-gray-200 dark:bg-gray-700 text-gray-500 font-bold font-jakarta cursor-not-allowed ${size}`}>{isFull ? "Event Full" : "Registration Closed"}</button>;
  };

  const ghost = "flex w-full items-center justify-center gap-2 h-11 rounded-md border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-white text-sm font-semibold font-jakarta hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors";

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-6 pt-3 md:pt-5 pb-28 md:pb-20">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[13px] font-jakarta text-gray-500 dark:text-gray-400 mb-3 md:mb-5">
        <Link href="/" className="hover:text-brand transition-colors inline-flex items-center min-h-11 md:min-h-0">Home</Link>
        <span aria-hidden>/</span>
        <Link href="/events" className="hover:text-brand transition-colors inline-flex items-center min-h-11 md:min-h-0">AI Events</Link>
        <span aria-hidden>/</span>
        <span className="font-medium text-gray-900 dark:text-white truncate max-w-[250px]">{event.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-6 md:gap-8 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start">
        {/* ─── Cover, title and the key facts ─── */}
        <div className="min-w-0 flex flex-col gap-6 md:gap-8">
          {/* One card holds the cover and the heading under it. The cover is 16:9 (the shape the event form asks
              for); without one the card starts at the title. */}
          <div ref={heroRef} style={pairStyle} className="flex flex-col lg:min-h-[var(--pair-h)] overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
          {event.coverImageUrl && (
            /* The cover has its own frame inside the card, with a thin even gap. The card's corner is 12px and the
               gap is 7px (6px of space plus the 1px border), so the cover's corner is 5px and the two edges run parallel. */
            <div className="m-1.5 mb-0 aspect-[16/9] overflow-hidden rounded-[5px] bg-gray-100 dark:bg-gray-800">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={event.coverImageUrl}
                alt={event.title}
                className="w-full h-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            </div>
          )}

          <section className="flex flex-col gap-3 p-4 pt-3.5 md:p-6 md:pt-5">
            {(event.status === "CANCELLED" || event.status === "POSTPONED") && (
              <p role="status" className={`rounded-xl border px-3 py-2 text-sm font-medium ${event.status === "CANCELLED" ? "border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300" : "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"}`}>
                {event.status === "CANCELLED"
                  ? "This event was cancelled. Registered attendees were emailed, and paid tickets are refunded."
                  : "This event is postponed. The host will share the new date; registration is paused until then."}
              </p>
            )}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5 md:gap-2 font-jakarta text-[11px] font-semibold uppercase tracking-wide md:text-[10px] md:font-medium md:tracking-wider">
                <span className="rounded-full bg-brand/10 px-2.5 py-1.5 md:px-2 md:py-1 text-brand">{event.category.replace(/_/g, " ")}</span>
                <span className="rounded-full bg-gray-200/70 px-2.5 py-1.5 md:px-2 md:py-1 text-gray-700 dark:bg-gray-800 dark:text-gray-300">{FORMAT_LABEL[event.format] ?? event.format.replace(/_/g, " ")}</span>
                {!isExternal && price.free && <span className="rounded-full bg-green-100 px-2.5 py-1.5 md:px-2 md:py-1 text-green-800 dark:bg-green-950/60 dark:text-green-300">{price.label}</span>}
              </div>
              {/* Phones: share and save sit here; from tablet up they are in the registration card. */}
              <div className="flex shrink-0 items-center gap-2 md:hidden">
                <ShareMenu url={eventUrl} title={`${event.title} — Udyaibase Events`} utmCampaign="event_share" variant="icon" size="lg" className="[&>button]:!rounded-md" entityType="EVENT" entityId={event.id} />
                <BookmarkButton type="event" itemId={event.slug} itemName={event.title} className="!w-11 !h-11 !rounded-md" />
              </div>
            </div>
            <h1 className="font-sora font-bold md:font-semibold text-xl leading-tight sm:text-2xl md:text-[26px] md:leading-snug md:tracking-tight text-navy dark:text-white">{event.title}</h1>
            {event.subtitle && !(isExternal && event.subtitle.startsWith("Hosted by ")) && (
              <p className="max-w-[640px] font-jakarta text-sm md:text-base leading-relaxed text-gray-600 dark:text-gray-300">{event.subtitle}</p>
            )}
            {event.hostStartupName && (
              <div className="flex items-center gap-3 pt-1 font-jakarta">
                <span className="grid w-10 h-10 shrink-0 place-items-center rounded-md bg-gray-100 dark:bg-gray-800 text-sm font-bold text-gray-500 dark:text-gray-400"><CompanyMark /></span>
                <div className="flex flex-col gap-0.5">
                  <span className="text-xs text-gray-500 dark:text-gray-400">Organised by</span>
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white">
                    {event.hostStartupSlug ? <Link href={`/startups/${event.hostStartupSlug}`} className="transition-colors hover:text-brand">{event.hostStartupName}</Link> : event.hostStartupName}
                    <BadgeCheck className="w-4 h-4 text-green-700 dark:text-green-400" role="img" aria-label="Verified startup" />
                  </span>
                </div>
              </div>
            )}
          </section>
          <div ref={heroSpacerRef} aria-hidden className="flex-1" />
          </div>

          {/* Key details: four cards on wider screens, one card with rows on phones. */}
          <section aria-label="Key details" className={`${CARD} divide-y divide-gray-100 dark:divide-gray-800 md:divide-y-0 md:border-0 md:bg-transparent md:dark:bg-transparent md:rounded-none md:grid md:grid-cols-2 md:gap-3 md:[&>div]:rounded-lg md:[&>div]:border md:[&>div]:border-gray-200 md:[&>div]:bg-white md:dark:[&>div]:border-gray-800 md:dark:[&>div]:bg-gray-900`}>
            <Fact icon={Calendar} title={dateLong}>
              <span className="md:hidden">{timeRange} · </span>
              <button type="button" onClick={addToCalendar} className="font-semibold text-brand transition-colors hover:text-brand-700 dark:hover:text-brand-300">Add to calendar</button>
            </Fact>
            <div className="max-md:hidden"><Fact icon={Clock} title={timeRange}>{zoneAndLength(event)}</Fact></div>
            {(place || event.format === "HYBRID") && (
              <Fact icon={online ? Video : MapPin} title={place || "Venue to be announced"}>
                {online ? "The link is emailed after you register"
                  : <span className="inline-flex items-center gap-1.5"><Lock className="w-3 h-3 shrink-0" aria-hidden />Full address shared after registration</span>}
              </Fact>
            )}
            <div className="max-md:hidden">
              <Fact icon={Users} title={event.capacity ? `${event.capacity} seats` : "Open registration"}>
                {event.registrationCount} going{spotsLeft !== null && spotsLeft > 0 ? ` · ${spotsLeft} left` : ""}
              </Fact>
            </div>
          </section>

          {/* Phones: who is hosting. From tablet up this is its own card beside the registration card. */}
          {showHost && (
            <section className="flex items-center gap-3 font-jakarta md:hidden">
              {hostAvatar(44)}
              <div className="min-w-0 flex flex-col gap-0.5">
                <span className="text-xs text-gray-500 dark:text-gray-400">Hosted by</span>
                <span className="text-sm font-semibold text-gray-900 dark:text-white">{hostName || event.sourceName}{hostNote && <span className={isExternal ? "font-normal text-gray-500 dark:text-gray-400" : "text-green-700 dark:text-green-400"}> · {hostNote}</span>}</span>
              </div>
            </section>
          )}
          {canReachHost && <div className="md:hidden -mt-2"><HostActions slug={event.slug} hostName={hostName!} /></div>}
        </div>

        {/* ─── Registration card and host: beside the page on desktop, under the key facts on tablets ─── */}
        <aside ref={asideRef} style={pairStyle} className="hidden md:flex flex-col gap-4 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-32 lg:min-h-[var(--pair-h)]">
          <div className="flex flex-col gap-3.5 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-[0_8px_24px_rgba(11,15,25,0.06)] lg:flex-1">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1 font-jakarta">
                <span className="text-[13px] font-medium text-gray-500 dark:text-gray-400">{isExternal ? "Hosted externally" : tierLabel}</span>
                <span className="font-sora text-2xl leading-tight font-bold text-navy dark:text-white">{isExternal ? (event.sourceName || "External event") : price.label}</span>
              </div>
              <BookmarkButton type="event" itemId={event.slug} itemName={event.title} className="!w-11 !h-11 !rounded-md shrink-0" />
            </div>
            <div className="flex flex-col gap-2 font-jakarta text-[13px] text-gray-700 dark:text-gray-300">
              <div className="flex items-center gap-2.5"><Calendar className="w-4 h-4 shrink-0 text-gray-500" aria-hidden />{dateShort} · {timeRange}</div>
              {place && <div className="flex items-center gap-2.5">{online ? <Video className="w-4 h-4 shrink-0 text-gray-500" aria-hidden /> : <MapPin className="w-4 h-4 shrink-0 text-gray-500" aria-hidden />}{place}</div>}
            </div>
            {/* Who is going, and how many seats are left when the host set a limit. */}
            {!isExternal && (
              <>
                {(event.registrationCount > 0 || event.capacity || closes) && (
                  <div className="font-jakarta">
                    <div className="flex items-center justify-between gap-3 text-[13px]">
                      <span className="inline-flex items-center gap-2.5 font-semibold text-gray-900 dark:text-white">
                        {/* Small profile circles for the first few people going, with their first letter only. */}
                        {goingInitials.length > 0 ? (
                          <span aria-hidden className="flex -space-x-1.5">
                            {goingInitials.map((letter, i) => (
                              <span key={i} className={`grid h-6 w-6 place-items-center rounded-full text-[10px] font-semibold ring-2 ring-white dark:ring-gray-900 ${GOING_TINTS[i % GOING_TINTS.length]}`}>{letter}</span>
                            ))}
                          </span>
                        ) : <Users className="w-4 h-4 text-gray-500" aria-hidden />}
                        {event.registrationCount} going
                      </span>
                      <span className="text-gray-500 dark:text-gray-400">{[spotsLeft !== null ? (spotsLeft > 0 ? `${spotsLeft} of ${event.capacity} seats left` : "Full") : "", closes ? `Closes ${closes}` : ""].filter(Boolean).join(" · ")}</span>
                    </div>
                    {event.capacity ? (
                      <div role="img" aria-label={`${event.registrationCount} of ${event.capacity} seats taken`} className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                        <i className="block h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.round((event.registrationCount / event.capacity) * 100))}%` }} />
                      </div>
                    ) : null}
                  </div>
                )}
              </>
            )}
            {/* Any spare height sits above the button, so the button and what follows stay at the bottom of the card. */}
            <div ref={asideSpacerRef} aria-hidden className="flex-1 -my-[7px]" />
            <div className="flex flex-col gap-3">
            {registerButton(true)}
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={addToCalendar} className={ghost}><CalendarPlus className="w-4 h-4" aria-hidden />Calendar</button>
              <ShareMenu url={eventUrl} title={`${event.title} — Udyaibase Events`} utmCampaign="event_share" variant="button" buttonLabel="Share" buttonClassName={ghost} entityType="EVENT" entityId={event.id} />
            </div>
            <p className="text-center font-jakarta text-xs leading-normal text-gray-500 dark:text-gray-400">
              {isExternal
                ? `This event is hosted externally${event.sourceName ? ` on ${event.sourceName}` : ""}. Registration is managed by the organizer.`
                : <>Already registered? <Link href="/events/my-events" className="font-semibold text-brand transition-colors hover:text-brand-700 dark:hover:text-brand-300">See your tickets</Link></>}
            </p>
            </div>
          </div>

          {showHost && (
            <div className="flex flex-col gap-3 rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 font-jakarta">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">Hosted by</span>
              <div className="flex items-center gap-3">
                {hostAvatar(44)}
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">{hostName || event.sourceName}</span>
                  {hostNote && <span className={`text-xs ${isExternal ? "text-gray-500 dark:text-gray-400" : "font-semibold text-green-700 dark:text-green-400"}`}>{hostNote}</span>}
                </div>
              </div>
              {canReachHost && <HostActions slug={event.slug} hostName={hostName!} />}
            </div>
          )}
        </aside>

        {/* ─── The rest of the page ─── */}
        <div className="min-w-0 flex flex-col gap-8 md:gap-10">
          <DescriptionSection description={event.description} />

          {highlights.length > 0 && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>What you&apos;ll get</h2>
              <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
                {highlights.map((h) => (
                  <li key={h} className={`${CARD} flex items-center gap-3 px-3.5 py-3 md:px-4 md:py-3.5 font-jakarta text-sm font-medium text-gray-900 dark:text-white`}>
                    <Check className="w-5 h-5 shrink-0 text-brand" aria-hidden />{h}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {recap}

          {agenda.length > 0 && (
            <ScheduleView
              sessions={agenda}
              tracks={Array.isArray((event as { agendaTracks?: unknown }).agendaTracks) ? ((event as { agendaTracks?: string[] }).agendaTracks ?? []) : []}
              event={{ slug: event.slug, title: event.title, startAt: event.startAt, timezone: event.timezone, location: online ? "Online" : [event.venueName, event.city].filter(Boolean).join(", "), ended: new Date(event.endAt) < new Date() }}
            />
          )}

          {speakers.length > 0 && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>Speakers</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {speakers.map((s) => (
                  <div key={s.id} className={`${CARD} flex items-center gap-3 p-3.5 font-jakarta sm:flex-col sm:items-start sm:p-5`}>
                    <span className="grid w-12 h-12 sm:w-16 sm:h-16 shrink-0 place-items-center overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800 text-lg font-bold text-gray-500 dark:text-gray-400">
                      {s.headshotUrl ? <Image src={s.headshotUrl} alt={s.name} width={64} height={64} sizes="64px" className="w-full h-full object-cover" /> : <PersonMark />}
                    </span>
                    <div className="min-w-0 flex flex-col gap-0.5">
                      <span className="text-sm sm:text-[15px] font-semibold text-gray-900 dark:text-white">{s.name}</span>
                      {(s.title || s.company) && <span className="text-[13px] text-gray-600 dark:text-gray-300">{[s.title, s.company].filter(Boolean).join(", ")}</span>}
                      {s.talkTitle && <span className={`${SUB} mt-1.5`}>{s.talkTitle}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {sponsors}

          {tags.length > 0 && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>Topics</h2>
              <div className="flex flex-wrap gap-2 md:gap-2.5">
                {tags.map((tag) => (
                  <span key={tag.canonicalName} className="rounded-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3.5 py-2 md:px-4 md:py-2.5 font-jakarta text-sm font-medium text-gray-900 dark:text-white">{tag.name}</span>
                ))}
              </div>
            </section>
          )}

          {audience.length > 0 && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>Who should attend</h2>
              <ul className="flex flex-wrap gap-2 md:gap-2.5">
                {audience.map((a) => (
                  <li key={a} className="rounded-full border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-3.5 py-2 md:px-4 md:py-2.5 font-jakarta text-sm font-medium text-gray-900 dark:text-white">{a}</li>
                ))}
              </ul>
            </section>
          )}

          {!online && place && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>Location</h2>
              <div className={`${CARD} flex items-center gap-3.5 px-4 py-4 md:px-5 font-jakarta`}>
                <span className="grid w-10 h-10 shrink-0 place-items-center rounded-md bg-brand/10 text-brand"><MapPin className="w-5 h-5" aria-hidden /></span>
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-gray-900 dark:text-white">{event.venueName || event.city}</span>
                  <span className={SUB}>{event.venueName && event.city ? `${event.city} · ` : ""}exact address after registration</span>
                </div>
              </div>
            </section>
          )}

          {faqs.length > 0 && (
            <section className="flex flex-col gap-3">
              <h2 className={H2}>FAQs</h2>
              <dl className={`${CARD} divide-y divide-gray-100 dark:divide-gray-800 font-jakarta`}>
                {faqs.map((f) => (
                  <div key={f.q} className="flex flex-col gap-1.5 px-4 py-4 md:px-5">
                    <dt className="text-sm font-semibold text-gray-900 dark:text-white">{f.q}</dt>
                    <dd className="text-sm leading-relaxed text-gray-600 dark:text-gray-300 whitespace-pre-line">{f.a}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {similarEvents.length > 0 && (
            <section className="flex flex-col gap-3 md:gap-4">
              <h2 className={H2}>Similar events</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {similarEvents.map((se) => (
                  <Link key={se.id} href={`/events/${se.slug}`} className={`${CARD} group p-4 font-jakarta transition-colors hover:border-brand/30`}>
                    <p className="text-xs font-bold uppercase text-brand mb-1">{se.category.replace(/_/g, " ")}</p>
                    <p className="text-sm font-semibold text-gray-900 dark:text-white group-hover:text-brand transition-colors line-clamp-2">{se.title}</p>
                    <p className={`${SUB} mt-2`}>
                      {eventInstant(se.startAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: safeZone(event.timezone) })}
                      {se.venueName && ` · ${se.venueName}`}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {!isExternal && (
            <div>
              <ReportButton endpoint={`/api/events/${encodeURIComponent(event.slug)}/report`} title={event.title} noun="event" reasons={EVENT_REPORT_REASONS}
                note="Legitimate hosts never ask for payment outside the registration page." />
            </div>
          )}
        </div>
      </div>

      {/* ─── Phones: price and Register at the bottom of the screen. Sits above the bottom menu and, on a
          first visit, above the cookie banner (which reports its height in --cookie-banner-space). ─── */}
      {showStickyBar && (
        <div
          data-sticky-register
          className="md:hidden fixed inset-x-0 z-40 border-t border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-950 px-4 py-2.5 flex items-center gap-3.5 shadow-[0_-6px_20px_rgba(11,15,25,0.06)]"
          style={{ bottom: "calc(4.0625rem + env(safe-area-inset-bottom, 0px) + var(--cookie-banner-space, 0px))" }}
        >
          <div className="min-w-0 shrink-0 max-w-[45%] font-jakarta">
            <p className="font-sora text-lg leading-tight font-bold text-navy dark:text-white truncate">{isExternal ? (event.sourceName || "External event") : price.label}</p>
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-400 truncate">
              {!isExternal && spotsLeft !== null ? `${spotsLeft} of ${event.capacity} seats left` : `${dateShort} · ${formatTime(event.startAt, event.timezone)}`}
            </p>
          </div>
          <div className="min-w-0 flex-1">{registerButton(false)}</div>
        </div>
      )}

      {/* ─── The account offer, opened by Register for signed-out readers. Drawn at the end of the page, so the
          phone bar's own positioning cannot trap it. ─── */}
      {offerAccount && typeof document !== "undefined" && createPortal(
        <SignupCard
          title={isExternal ? "Keep your AI events in one place" : "Register faster with a free account"}
          intro="One free account keeps your tickets together and works across Udyaibase. It takes under a minute."
          lines={[
            "All your tickets and event links in one place",
            "Save events and come back to them later",
            "One account for AI events, jobs, startups and tools",
          ]}
          onClose={() => setOfferAccount(false)}
          skip={isExternal
            ? { label: `Continue to ${event.sourceName || "the event site"} without an account`, href: event.sourceUrl || undefined, newTab: true, onClick: () => setOfferAccount(false) }
            : { label: "Continue without an account", onClick: () => { setOfferAccount(false); setShowRegistration(true); } }}
        />,
        document.body,
      )}

      {/* ─── Registration Modal ─── */}
      {showRegistration && (
        <RegistrationModal
          event={event}
          customQuestions={customQuestions}
          ticketTiers={ticketTiers}
          onClose={() => setShowRegistration(false)}
        />
      )}
    </div>
  );
}

// ─── About: shown in full on wider screens; on phones the first lines with "Read more" ───
function DescriptionSection({ description }: { description: any }) {
  const [expanded, setExpanded] = useState(false);

  if (!description) return null;

  // Plain text, editor HTML, or a rich-text document from imported events (see lib/events/description).
  const html = descriptionHtml(description);
  const text = html ? "" : descriptionText(description);

  if (!html && !text) return null;

  const isLong = html ? html.length > 500 : (text.split("\n").length > 4 || text.length > 300);
  const clamp = isLong && !expanded ? "max-md:line-clamp-5" : "";

  return (
    <section className="flex flex-col gap-2.5 md:gap-3.5">
      <h2 className={H2}><span className="md:hidden">About</span><span className="max-md:hidden">About this event</span></h2>
      {html ? (
        <div
          className={`prose prose-sm dark:prose-invert max-w-none font-jakarta text-gray-700 dark:text-gray-300 ${clamp}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : (
        <div className={`text-sm md:text-[15px] text-gray-700 dark:text-gray-300 font-jakarta whitespace-pre-wrap leading-[1.7] ${clamp}`}>
          {text}
        </div>
      )}
      {isLong ? (
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="md:hidden self-start text-sm text-brand font-semibold font-jakarta transition-colors hover:text-brand-700 dark:hover:text-brand-300 min-h-11 inline-flex items-center"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      ) : null}
    </section>
  );
}
