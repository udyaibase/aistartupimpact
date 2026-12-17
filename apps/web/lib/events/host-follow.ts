import { prisma } from '@udyaibase/database';
import { sendEmail } from '@/lib/email/send';
import { announceToFollowers } from './announce';
import { notifyOrganizer } from '@/lib/organizer-notify';
import { hostFollowToken } from './after-event';
import { utcToZoned } from './zoned-time';

/**
 * Following and contacting an event host, from the public event page.
 *
 * Follow: someone leaves an email, confirms it (double opt-in, like a series), and then gets one email each time
 * that host publishes a new public event. Contact: a visitor's message is emailed to the host with the visitor as
 * the reply-to, so the host's own address is never shown on the site. Messages are not stored.
 */

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');
export const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const HOST_MESSAGE = { min: 20, max: 1000, nameMax: 80 };

export const confirmHostFollowUrl = (followerId: string) => `${SITE}/api/events/host-follow/confirm?t=${encodeURIComponent(hostFollowToken(followerId, 'confirm'))}`;
export const stopHostFollowUrl = (followerId: string) => `${SITE}/events/hosts/unfollow?t=${encodeURIComponent(hostFollowToken(followerId, 'stop'))}`;
export const stopHostFollowPostUrl = (followerId: string) => `${SITE}/api/events/host-follow/stop?t=${encodeURIComponent(hostFollowToken(followerId, 'stop'))}`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function shell(body: string, footer: string): string {
  return `<!doctype html><html><body style="margin:0;background:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px"><tr><td style="padding:32px">${body}</td></tr></table>
<p style="font-size:12px;color:#6b7280;margin:16px 0 0;line-height:1.6">${footer}</p>
</td></tr></table></body></html>`;
}
const button = (href: string, label: string) =>
  `<p style="margin:22px 0 6px"><a href="${href}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:14px">${esc(label)}</a></p>`;

/** The event's host, if it is a native event that is live. Imported (external) events have no host to follow or write to. */
export async function hostOfEvent(slug: string) {
  const event = await prisma.event.findFirst({
    where: { slug, deletedAt: null, sourceUrl: null, status: { in: ['PUBLISHED', 'COMPLETED', 'POSTPONED'] } },
    select: { id: true, slug: true, title: true, organizer: { select: { id: true, name: true, email: true, status: true, deletedAt: true } } },
  });
  if (!event || !event.organizer || event.organizer.deletedAt || event.organizer.status === 'SUSPENDED') return null;
  return event;
}

/** Step one of following: confirm the address. Nothing else is sent until they do. */
export async function sendHostFollowConfirmation(f: { id: string; email: string }, hostName: string) {
  return sendEmail({
    to: f.email, type: 'host_follow_confirm', subject: `Confirm: new events from ${hostName}`,
    html: shell(
      `<h1 style="margin:0 0 12px;font-size:20px;color:#111827">Confirm you want updates</h1>
<p style="margin:0;font-size:15px;line-height:1.6">Confirm and we’ll email you when <strong>${esc(hostName)}</strong> publishes a new event on Udyaibase. One email per event, nothing else.</p>
${button(confirmHostFollowUrl(f.id), 'Confirm')}`,
      `Didn’t ask for this? Ignore this email and you won’t hear from us.`,
    ),
  });
}

function eventWhen(e: { startAt: Date; timezone: string }): string {
  const { date, time } = utcToZoned(e.startAt, e.timezone);
  const d = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return time ? `${d}, ${time}` : d;
}

/**
 * Tell a host's confirmed followers about newly published public events. Each event is announced once. Someone who
 * also follows the event's series is left to the series email, so nobody gets two emails about one event.
 */
export async function announceHostEvents(now = new Date()) {
  const select = { id: true, slug: true, title: true, startAt: true, timezone: true, venueName: true, format: true, seriesId: true, organizer: { select: { id: true, name: true } } } as const;
  const live = { status: 'PUBLISHED' as const, deletedAt: null, visibility: 'PUBLIC' as const, sourceUrl: null, startAt: { gt: now } };
  return announceToFollowers({
    job: 'host-new',
    fresh: () => prisma.event.findMany({ where: { hostAnnouncedAt: null, ...live }, select, take: 20 }),
    byIds: (ids) => prisma.event.findMany({ where: { id: { in: ids }, ...live }, select }),
    claim: async (e) => !!e.organizer && (await prisma.event.updateMany({ where: { id: e.id, hostAnnouncedAt: null }, data: { hostAnnouncedAt: now } })).count > 0,
    followers: async (e, after, take) => e.organizer ? prisma.eventOrganizerFollower.findMany({
      where: { organizerId: e.organizer.id, confirmedAt: { not: null }, unsubscribedAt: null, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' }, select: { id: true, email: true }, take,
    }) : [],
    keep: async (e, followers) => {
      if (!e.seriesId) return followers;
      const viaSeries = new Set((await prisma.eventSeriesFollower.findMany({
        where: { seriesId: e.seriesId, confirmedAt: { not: null }, unsubscribedAt: null, email: { in: followers.map((f) => f.email) } },
        select: { email: true },
      })).map((f) => f.email));
      return followers.filter((f) => !viaSeries.has(f.email));
    },
    email: (e, f) => {
      const where = e.format === 'VIRTUAL' ? 'Online' : e.venueName ?? '';
      return {
        to: f.email, type: 'host_new_event', subject: `New from ${e.organizer!.name}: ${e.title}`,
        headers: { 'List-Unsubscribe': `<${stopHostFollowPostUrl(f.id)}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
        html: shell(
          `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#6b7280">New event from ${esc(e.organizer!.name)}</p>
<h1 style="margin:0 0 10px;font-size:20px;color:#111827">${esc(e.title)}</h1>
<p style="margin:0;font-size:15px;line-height:1.6">${esc(eventWhen(e))}${where ? ` · ${esc(where)}` : ''}</p>
${button(`${SITE}/events/${e.slug}`, 'See the event and register')}`,
          `You follow ${esc(e.organizer!.name)} on Udyaibase Events.<br><a href="${stopHostFollowUrl(f.id)}" style="color:#6b7280">Stop these emails</a>`,
        ),
      };
    },
  });
}

/** Email a visitor's message to the host. The visitor is the reply-to; the host's address never leaves the server. */
export async function sendHostMessage(opts: { event: { id: string; slug: string; title: string }; host: { id: string; name: string; email: string }; name: string; email: string; message: string }) {
  const { event, host, name, email, message } = opts;
  const result = await sendEmail({
    to: host.email, replyTo: email, type: 'host_contact', subject: `Question about ${event.title}`,
    html: shell(
      `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#6b7280">Message about <a href="${SITE}/events/${event.slug}" style="color:#6b7280">${esc(event.title)}</a></p>
<h1 style="margin:0 0 14px;font-size:20px;color:#111827">${esc(name)} sent you a message</h1>
<p style="margin:0;font-size:15px;line-height:1.7;white-space:pre-wrap">${esc(message)}</p>
<p style="margin:18px 0 0;font-size:14px;line-height:1.6;color:#374151">Reply to this email to answer ${esc(name)} at ${esc(email)}.</p>`,
      `Sent from the “Contact host” form on your Udyaibase event page. Udyaibase did not write or check this message. Never share passwords or take payment outside your registration page.`,
    ),
  });
  if (result.success) await notifyOrganizer(host.id, { type: 'host_message', title: `Message about ${event.title}`, message: `${name} wrote to you from your event page. Check your email to reply.` });
  return result;
}
