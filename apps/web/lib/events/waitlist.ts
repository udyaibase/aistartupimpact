import { prisma } from '@udyaibase/database';
import { sendEmailBatch, sendEmailFireAndForget } from '@/lib/email/send';
import { effectiveHostPlan, registrationLimit, EVENT_BOOST, HOST_PLANS } from '@/lib/events/plans';
import { sendConfirmationEmail } from '@/lib/events/register-event';
import { refreshPaths } from '@/lib/revalidate';
import { notifyOrganizer } from '@/lib/organizer-notify';

/**
 * Waitlist follow-ups: telling a host once when their plan's registration cap starts turning people away,
 * and moving waitlisted people into spots that open when the limit rises (Boost or Pro).
 */

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');
const FROM = `Udyaibase Events <${process.env.RESEND_FROM_EMAIL || 'no-reply@udyaibase.com'}>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const shell = (body: string) => `<!doctype html><html><body style="margin:0;background:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px">
<tr><td style="padding:32px">${body}</td></tr></table>
<p style="font-size:12px;color:#6b7280;margin:16px 0 0">Udyaibase Events &middot; AI events across India</p>
</td></tr></table></body></html>`;
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#A50F15;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px">${label}</a>`;
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN')}`;

/** To the attendee: on the waitlist (no ticket yet), or waiting for the host to approve. */
export function sendRegistrationStatusEmail(opts: { to: string; name: string; eventTitle: string; slug: string; status: 'WAITLISTED' | 'PENDING_APPROVAL'; position?: number; notMeUrl?: string }) {
  const waitlisted = opts.status === 'WAITLISTED';
  sendEmailFireAndForget({
    to: opts.to,
    from: FROM,
    subject: waitlisted ? `You’re on the waitlist for ${opts.eventTitle}` : `Request received: ${opts.eventTitle}`,
    type: waitlisted ? 'event_waitlisted' : 'event_pending_approval',
    html: shell(`<h1 style="font-size:20px;margin:0 0 8px">${waitlisted ? 'You’re on the waitlist' : 'Your request is with the host'}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Hi ${esc(opts.name || 'there')}, ${waitlisted
      ? `<strong>${esc(opts.eventTitle)}</strong> is full right now${opts.position ? ` and you’re number ${opts.position} in line` : ''}. If a spot opens, you’ll get it automatically and we’ll email your ticket.`
      : `the host of <strong>${esc(opts.eventTitle)}</strong> reviews every request. We’ll email you, with your ticket, as soon as you’re approved.`}</p>
<p style="margin:0 0 16px;font-size:14px;color:#6b7280">This isn’t a ticket yet, so please don’t go to the venue until you hear from us.</p>
<p style="margin:0">${button(`${SITE}/events/${opts.slug}`, 'View the event')}</p>${opts.notMeUrl ? `
<p style="margin:20px 0 0;font-size:12px;color:#6b7280">Didn’t register for this? <a href="${opts.notMeUrl}" style="color:#6b7280;text-decoration:underline">Tell us</a> and we’ll cancel it.</p>` : ''}`),
  });
}

/**
 * To everyone with a seat: the join link for an online or hybrid event, when the host adds or changes it after they
 * registered. Their ticket email has the link as it was on the day they registered (or none), so without this they
 * would be holding a dead link. Returns how many people were emailed.
 */
export async function sendMeetingLinkUpdate(eventId: string): Promise<number> {
  const ev = await prisma.event.findFirst({
    where: { id: eventId, deletedAt: null, status: 'PUBLISHED' },
    select: { title: true, slug: true, startAt: true, endAt: true, timezone: true, format: true, meetingLink: true },
  });
  if (!ev || ev.format === 'IN_PERSON' || ev.endAt < new Date() || !ev.meetingLink || !/^https:\/\/\S+$/i.test(ev.meetingLink)) return 0;
  const people = await prisma.eventRegistration.findMany({
    where: { eventId, deletedAt: null, status: { in: ['CONFIRMED', 'CHECKED_IN'] }, guestEmail: { not: null } },
    select: { guestEmail: true, guestName: true },
  });
  const timeZone = ev.timezone || 'Asia/Kolkata';
  const when = `${ev.startAt.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone })}, ${ev.startAt.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone })}`;
  const link = esc(ev.meetingLink);
  // 100 emails per call to the email service, and each call is waited for: a big event is a few calls, and none
  // is cut off when the request ends (one un-awaited send per person could be, and ran into the rate limit).
  const mail = people.map((p) => ({
      to: p.guestEmail!,
      from: FROM,
      subject: `Join link for ${ev.title}`,
      type: 'event_meeting_link',
      html: shell(`<h1 style="font-size:20px;margin:0 0 8px">Here’s where to join</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Hi ${esc((p.guestName || 'there').split(' ')[0])}, the host of <strong>${esc(ev.title)}</strong> (${esc(when)}) has set the link for joining online. Use this one; it replaces any link in an earlier email.</p>
<p style="margin:0 0 16px">${button(link, 'Join the event')}</p>
<p style="margin:0 0 16px;font-size:13px;color:#6b7280;word-break:break-all">${link}</p>
<p style="margin:0;font-size:12px;color:#6b7280">This link is for registered attendees. Please don’t share it.</p>`),
  }));
  let sent = 0;
  for (let i = 0; i < mail.length; i += 100) {
    const results = await sendEmailBatch(mail.slice(i, i + 100));
    sent += results.filter((r) => r.success).length;
  }
  return sent;
}

/** Tell the host, once per event, that people are being waitlisted because of their plan's cap. */
export async function notifyHostPlanLimit(eventId: string): Promise<boolean> {
  const claimed = await prisma.event.updateMany({ where: { id: eventId, planLimitNotifiedAt: null }, data: { planLimitNotifiedAt: new Date() } });
  if (!claimed.count) return false;
  const ev = await prisma.event.findUnique({
    where: { id: eventId },
    select: { title: true, boostedAt: true, capacity: true, organizerId: true, organizer: { select: { email: true, name: true, plan: true, planExpiresAt: true } } },
  });
  if (!ev?.organizer?.email || ev.organizer.email.endsWith('@udyaibase.com')) return false;
  const plan = effectiveHostPlan(ev.organizer);
  const cap = registrationLimit(plan, { boostedAt: ev.boostedAt, capacity: null });
  const canBoost = !ev.boostedAt && cap < EVENT_BOOST.registrationsPerEvent;
  await notifyOrganizer(ev.organizerId, { type: 'plan_limit_reached', title: `${ev.title} reached ${cap.toLocaleString('en-IN')} registrations`, message: `That’s the most your ${plan.name} plan includes per event, so new sign-ups join the waitlist. ${canBoost ? 'Boost this event or go Pro for more spots.' : 'Go Pro for more spots.'}`, link: '/organizer/billing' });
  sendEmailFireAndForget({
    to: ev.organizer.email,
    from: FROM,
    subject: `${ev.title} reached ${cap.toLocaleString('en-IN')} registrations`,
    type: 'organizer_plan_limit_reached',
    html: shell(`<h1 style="font-size:20px;margin:0 0 8px">New sign-ups are going to the waitlist</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Hi ${esc(ev.organizer.name || 'there')}, <strong>${esc(ev.title)}</strong> reached ${cap.toLocaleString('en-IN')} registrations, the most your ${plan.name} plan includes per event. Everyone who registers now joins the waitlist.</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">${canBoost ? `Boost this event (${rupees(EVENT_BOOST.pricePaise)}, one time) for up to ${EVENT_BOOST.registrationsPerEvent.toLocaleString('en-IN')} registrations, or go Pro for ${HOST_PLANS.PRO.registrationsPerEvent.toLocaleString('en-IN')} per event.` : `Go Pro for up to ${HOST_PLANS.PRO.registrationsPerEvent.toLocaleString('en-IN')} registrations per event.`} People on the waitlist get the new spots automatically, in the order they signed up.</p>
<p style="margin:0">${button(`${SITE}/organizer/billing`, canBoost ? 'Boost or upgrade' : 'See plans')}</p>`),
  });
  return true;
}

/**
 * Fill spots that opened because the limit rose: earliest waitlisted first, each emailed their ticket.
 * Safe to call any time; does nothing when the event is still full. Returns how many were confirmed.
 */
export async function promoteWaitlist(eventId: string): Promise<number> {
  const ev = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, status: true, endAt: true, approvalRequired: true, capacity: true, boostedAt: true, registrationCount: true, deletedAt: true, organizer: { select: { plan: true, planExpiresAt: true, email: true } } },
  });
  if (!ev || ev.deletedAt || ev.status !== 'PUBLISHED' || ev.endAt < new Date() || !ev.organizer) return 0;
  // A seat someone is paying for right now is taken: its buyer is always confirmed when the payment lands.
  const holds = await prisma.eventRegistration.count({ where: { eventId, status: 'PENDING_PAYMENT', paymentExpiresAt: { gt: new Date() }, deletedAt: null } });
  const open = registrationLimit(effectiveHostPlan(ev.organizer), ev) - ev.registrationCount - holds;
  if (open <= 0) return 0;

  const promoted = await prisma.$queryRawUnsafe<{ guestName: string | null; guestEmail: string; qrToken: string }[]>(
    `UPDATE "EventRegistration" SET status = 'CONFIRMED', "waitlistReason" = NULL, "updatedAt" = NOW()
     WHERE id IN (
       SELECT id FROM "EventRegistration"
       WHERE "eventId" = $1 AND status = 'WAITLISTED' AND "deletedAt" IS NULL
       ORDER BY "registeredAt" ASC
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     RETURNING "guestName", "guestEmail", "qrToken"`,
    eventId, open,
  );
  // The limit went up, so tell the host again if they fill the new one too.
  await prisma.event.update({ where: { id: eventId }, data: { planLimitNotifiedAt: null } });
  for (const p of promoted) sendConfirmationEmail(eventId, p.guestEmail, p.guestName || 'there', p.qrToken).catch(() => {});
  if (promoted.length) {
    const e = await prisma.event.findUnique({ where: { id: eventId }, select: { slug: true } });
    if (e) refreshPaths([`/events/${e.slug}`]);
  }
  return promoted.length;
}

/** After a Pro upgrade: every upcoming event of the host. */
export async function promoteWaitlistsForOrganizer(organizerId: string): Promise<number> {
  const events = await prisma.event.findMany({
    where: { organizerId, deletedAt: null, status: 'PUBLISHED', endAt: { gt: new Date() }, registrations: { some: { status: 'WAITLISTED', deletedAt: null } } },
    select: { id: true },
  });
  let n = 0;
  for (const e of events) n += await promoteWaitlist(e.id);
  return n;
}
