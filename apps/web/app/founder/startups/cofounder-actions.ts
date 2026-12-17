'use server';

import crypto from 'crypto';
import { revalidatePath } from 'next/cache';
import { prisma } from '@udyaibase/database';
import { requireFounderAuth } from '@/lib/founder-auth';
import { sendEmail } from '@/lib/email/send';
import { isPlausibleEmail, normalizeEmail } from '@/lib/startups/contact-email';
import { notifyFounder } from '@/lib/founder/notify';
import { refreshPublicListing } from '@/lib/founder/refresh-listing';
import { forgetPublicFounder } from '@/lib/founder/public-profile';
import { refreshPaths } from '@/lib/revalidate';
import { entryLabel, founderEntries, linkableEntries, matchLinks } from '@/lib/startups/founder-entries';

/**
 * Linking a co-founder to their own founder account. A startup's founders are a list of names the owner typed; this
 * ties one of those names to a real account, so the name links to that person's public page and the startup shows on
 * it. The owner sends a single-use link to the co-founder's email; they accept while signed in to a founder account
 * with exactly that email. Nothing is linked until they accept, and either side can undo it later.
 * Links last 14 days. It gives no access to the listing: that is what Team is for.
 */

const INVITE_DAYS = 14;
const MAX_INVITES_PER_DAY = 10;
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function mail(heading: string, lines: string[], cta?: { label: string; href: string }) {
  return `<!doctype html><html><body style="margin:0;background:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e5e7eb;border-radius:14px"><tr><td style="padding:32px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(heading)}</h1>
${lines.map((l) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151">${esc(l)}</p>`).join('')}
${cta ? `<p style="margin:20px 0 0"><a href="${cta.href}" style="display:inline-block;background:#111827;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:14px">${esc(cta.label)}</a></p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
}

type Result = { success: true } | { success: false; error: string };
/** `missing`: the person this link was for is no longer in the Founders list under that name (renamed or removed). */
export type CofounderRow = { id: string; name: string; toEmail: string; status: 'PENDING' | 'ACCEPTED'; expiresAt: string; handle: string | null; missing: boolean };
/** Someone in the Founders list the owner can link. `pos` is their place in the list. */
export type CofounderOption = { pos: number; label: string };

async function ownedStartup(startupId: string, userId: string) {
  const startup = await prisma.startup.findFirst({ where: { id: startupId, deletedAt: null }, select: { id: true, name: true, slug: true, ownerId: true, foundersData: true } });
  return startup && startup.ownerId === userId ? startup : null;
}

const openLinksOf = (startupId: string) => prisma.startupCofounder.findMany({
  where: { startupId, OR: [{ status: 'ACCEPTED' }, { status: 'PENDING', expiresAt: { gt: new Date() } }] },
  select: { id: true, name: true, nameIndex: true, toEmail: true, status: true, expiresAt: true, Founder: { select: { handle: true } } },
  orderBy: { createdAt: 'asc' },
});

/** For the owner's edit page: the people who can be linked, and the links that are pending or accepted. */
export async function getCofoundersAction(startupId: string): Promise<{ options: CofounderOption[]; links: CofounderRow[] }> {
  const session = await requireFounderAuth();
  const startup = await ownedStartup(startupId, session.userId);
  if (!startup) return { options: [], links: [] };
  const [rows, me] = await Promise.all([openLinksOf(startupId), prisma.founderUser.findUnique({ where: { id: session.userId }, select: { name: true } })]);
  const entries = founderEntries(startup.foundersData);
  const links = matchLinks(entries, rows).map(({ link: r, entry }) => ({
    id: r.id, name: entry ? entryLabel(entry, entries) : r.name, toEmail: r.toEmail, status: r.status as 'PENDING' | 'ACCEPTED',
    expiresAt: r.expiresAt.toISOString(), handle: r.Founder?.handle ?? null, missing: !entry,
  }));
  // Not the owner's own line (it already links to them), and not someone already linked or waiting.
  const options = linkableEntries(entries, me?.name, rows).map((e) => ({ pos: e.pos, label: entryLabel(e, entries) }));
  return { options, links };
}

export async function inviteCofounderAction(startupId: string, posRaw: number, toEmailRaw: string): Promise<Result> {
  const session = await requireFounderAuth();
  const startup = await ownedStartup(startupId, session.userId);
  if (!startup) return { success: false, error: 'Only the owner can link co-founders.' };
  const me = await prisma.founderUser.findUnique({ where: { id: session.userId }, select: { email: true, name: true } });
  const entries = founderEntries(startup.foundersData);
  const openNow = await openLinksOf(startupId);
  // The person is chosen by their place in the list, so two founders with the same name stay two people.
  const entry = linkableEntries(entries, me?.name, openNow).find((e) => e.pos === Number(posRaw));
  if (!entry) {
    return { success: false, error: entries.some((e) => e.pos === Number(posRaw))
      ? 'That person is already linked, has a link waiting, or is you.'
      : 'Choose one of the founders listed on this startup. Add them to the Founders section first, then save.' };
  }
  const name = entry.name;
  const toEmail = normalizeEmail(toEmailRaw);
  if (!isPlausibleEmail(toEmail)) return { success: false, error: 'Enter a valid email address.' };
  if (me && normalizeEmail(me.email) === toEmail) return { success: false, error: 'That’s your own email. Enter your co-founder’s email.' };

  const today = await prisma.startupCofounder.count({ where: { invitedById: session.userId, createdAt: { gt: new Date(Date.now() - 86_400_000) } } });
  if (openNow.some((o) => o.toEmail === toEmail)) return { success: false, error: 'That email already has a link for this startup.' };
  if (today >= MAX_INVITES_PER_DAY) return { success: false, error: 'Too many co-founder links today. Try again tomorrow.' };

  const token = crypto.randomBytes(32).toString('base64url');
  await prisma.startupCofounder.create({
    data: { startupId, name, nameIndex: entry.nameIndex, toEmail, tokenHash: hashToken(token), invitedById: session.userId, expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000) },
  });
  const sent = await sendEmail({
    to: toEmail,
    type: 'startup_cofounder',
    subject: `${me?.name || 'A founder'} listed you as a co-founder of ${startup.name} on Udyaibase`,
    html: mail(`Are you a co-founder of ${startup.name}?`, [
      `${me?.name || 'The owner'} listed ${name} as a co-founder of ${startup.name} on Udyaibase and says that’s you.`,
      `If you confirm, your name on ${startup.name}’s page links to your own founder page, and ${startup.name} shows on it. It gives you no access to edit the listing.`,
      `Sign in (or create a founder account) with this email address, ${toEmail}, then confirm. The link works once and expires in ${INVITE_DAYS} days.`,
      'If this isn’t you, ignore the email or decline; nothing changes unless you confirm.',
    ], { label: 'Review', href: `${SITE}/founder/cofounder/${token}` }),
  });
  if (!sent.success) {
    await prisma.startupCofounder.deleteMany({ where: { tokenHash: hashToken(token) } });
    return { success: false, error: 'We couldn’t send the email right now. Please try again in a few minutes.' };
  }
  revalidatePath(`/founder/startups/${startup.slug}`);
  return { success: true };
}

/** A link changed: refresh the startup's public page and the co-founder's own page. */
async function refreshLink(startupId: string, founderId: string | null) {
  await refreshPublicListing('startup', startupId);
  if (!founderId) return;
  const f = await prisma.founderUser.findUnique({ where: { id: founderId }, select: { handle: true } });
  if (f?.handle) { await forgetPublicFounder(f.handle); refreshPaths([`/founders/${f.handle}`, '/founders']); }
}

/**
 * The owner renamed (or re-ordered) someone in the Founders list, so a link no longer finds its person. The owner
 * points the link at the right line again. No new confirmation: the co-founder already confirmed this startup, and
 * only the owner decides who is listed on it.
 */
export async function relinkCofounderAction(linkId: string, posRaw: number): Promise<Result> {
  const session = await requireFounderAuth();
  const link = await prisma.startupCofounder.findUnique({ where: { id: linkId }, select: { id: true, status: true, expiresAt: true, startupId: true, founderId: true } });
  const startup = link ? await ownedStartup(link.startupId, session.userId) : null;
  if (!link || !startup) return { success: false, error: 'Only the owner can change co-founder links.' };
  if (link.status !== 'ACCEPTED' && !(link.status === 'PENDING' && link.expiresAt > new Date())) return { success: false, error: 'This link is no longer active.' };
  const me = await prisma.founderUser.findUnique({ where: { id: session.userId }, select: { name: true } });
  const entries = founderEntries(startup.foundersData);
  const others = (await openLinksOf(link.startupId)).filter((o) => o.id !== link.id);
  const entry = linkableEntries(entries, me?.name, others).find((e) => e.pos === Number(posRaw));
  if (!entry) return { success: false, error: 'Choose someone in your Founders section who isn’t linked yet.' };
  await prisma.startupCofounder.update({ where: { id: link.id }, data: { name: entry.name, nameIndex: entry.nameIndex } });
  if (link.status === 'ACCEPTED') await refreshLink(link.startupId, link.founderId);
  revalidatePath(`/founder/startups/${startup.slug}`);
  return { success: true };
}

/** The owner cancels a waiting link, or removes one that was accepted. */
export async function removeCofounderAction(linkId: string): Promise<Result> {
  const session = await requireFounderAuth();
  const link = await prisma.startupCofounder.findUnique({ where: { id: linkId }, select: { id: true, status: true, startupId: true, founderId: true, Startup: { select: { ownerId: true, slug: true, name: true } } } });
  if (!link || link.Startup.ownerId !== session.userId) return { success: false, error: 'Only the owner can change co-founder links.' };
  if (link.status !== 'PENDING' && link.status !== 'ACCEPTED') return { success: false, error: 'This link is no longer active.' };
  await prisma.startupCofounder.update({ where: { id: link.id }, data: { status: link.status === 'PENDING' ? 'CANCELLED' : 'REMOVED', respondedAt: new Date() } });
  if (link.status === 'ACCEPTED') {
    await notifyFounder(link.founderId, { type: 'cofounder_removed', title: `You’re no longer linked to ${link.Startup.name}`, message: `The owner of ${link.Startup.name} removed your co-founder link. It no longer shows on your public page.`, link: '/founder/profile?tab=public' });
    await refreshLink(link.startupId, link.founderId);
  }
  revalidatePath(`/founder/startups/${link.Startup.slug}`);
  return { success: true };
}

/** What the confirm page shows. Never reveals the startup to someone signed in with a different email. */
export async function lookupCofounderInvite(token: string) {
  const session = await requireFounderAuth();
  const link = await prisma.startupCofounder.findUnique({
    where: { tokenHash: hashToken(String(token ?? '')) },
    select: { status: true, expiresAt: true, toEmail: true, name: true, invitedById: true, founderId: true, Startup: { select: { name: true, logoUrl: true, ownerId: true, deletedAt: true } } },
  });
  if (!link || link.Startup.deletedAt) return { state: 'invalid' as const };
  // They just confirmed (the page reloads after the answer), or came back to a link they already accepted:
  // say so, instead of "this link is closed".
  if (link.status === 'ACCEPTED' && link.founderId === session.userId) return { state: 'accepted' as const, startupName: link.Startup.name };
  if (link.status !== 'PENDING' || link.Startup.ownerId !== link.invitedById) return { state: 'used' as const };
  if (link.expiresAt < new Date()) return { state: 'expired' as const };
  const me = await prisma.founderUser.findUnique({ where: { id: session.userId }, select: { email: true } });
  if (!me || normalizeEmail(me.email) !== link.toEmail) {
    return { state: 'wrong-account' as const, sentTo: link.toEmail.replace(/^(.{2}).*(@.*)$/, '$1***$2') };
  }
  const from = await prisma.founderUser.findUnique({ where: { id: link.invitedById }, select: { name: true } });
  return { state: 'ready' as const, startupName: link.Startup.name, logoUrl: link.Startup.logoUrl, listedAs: link.name, fromName: from?.name ?? 'The owner' };
}

export async function respondCofounderAction(token: string, accept: boolean): Promise<Result> {
  const session = await requireFounderAuth();
  const me = await prisma.founderUser.findUnique({ where: { id: session.userId }, select: { email: true, name: true } });
  if (!me) return { success: false, error: 'Please sign in again.' };
  const link = await prisma.startupCofounder.findUnique({
    where: { tokenHash: hashToken(String(token ?? '')) },
    select: { id: true, status: true, expiresAt: true, toEmail: true, invitedById: true, startupId: true, Startup: { select: { name: true, ownerId: true, deletedAt: true } } },
  });
  if (!link || link.Startup.deletedAt || link.status !== 'PENDING' || link.Startup.ownerId !== link.invitedById) return { success: false, error: 'This link is no longer valid.' };
  if (link.expiresAt < new Date()) return { success: false, error: 'This link has expired. Ask the owner to send a new one.' };
  if (normalizeEmail(me.email) !== link.toEmail) return { success: false, error: 'Sign in with the email the link was sent to.' };

  // Only one of two simultaneous answers can flip a PENDING link.
  const claimed = await prisma.startupCofounder.updateMany({
    where: { id: link.id, status: 'PENDING' },
    data: { status: accept ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date(), founderId: accept ? session.userId : null },
  });
  if (!claimed.count) return { success: false, error: 'This link is no longer valid.' };
  await notifyFounder(link.invitedById, accept
    ? { type: 'cofounder_accepted', title: `${me.name} confirmed they co-founded ${link.Startup.name}`, message: 'Their name on your startup’s page now links to their own founder page.', link: '/founder/startups' }
    : { type: 'cofounder_declined', title: `${me.name} declined the co-founder link`, message: `Nothing changed on ${link.Startup.name}’s page.`, link: '/founder/startups' });
  if (accept) await refreshLink(link.startupId, session.userId);
  return { success: true };
}

/** A co-founder removes their own accepted link. */
export async function leaveCofounderAction(linkId: string): Promise<Result> {
  const session = await requireFounderAuth();
  const r = await prisma.startupCofounder.updateMany({ where: { id: linkId, founderId: session.userId, status: 'ACCEPTED' }, data: { status: 'REMOVED', respondedAt: new Date() } });
  if (!r.count) return { success: false, error: 'That link is no longer active.' };
  const link = await prisma.startupCofounder.findUnique({ where: { id: linkId }, select: { startupId: true } });
  if (link) await refreshLink(link.startupId, session.userId);
  return { success: true };
}

/** The signed-in founder's own accepted co-founder links (for their public page editor). */
export async function myCofounderLinksAction(): Promise<{ id: string; startupName: string }[]> {
  const session = await requireFounderAuth();
  const rows = await prisma.startupCofounder.findMany({ where: { founderId: session.userId, status: 'ACCEPTED', Startup: { deletedAt: null } }, select: { id: true, Startup: { select: { name: true } } } });
  return rows.map((r) => ({ id: r.id, startupName: r.Startup.name }));
}
