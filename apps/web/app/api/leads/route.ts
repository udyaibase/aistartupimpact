import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { escapeEmailHtml } from '@udyaibase/utils';
import {
  BUDGET_RANGES, LEAD_KIND_LABEL, LEAD_OPEN_STATUSES, PARTNER_TYPES, STORY_CHANNELS, cleanLead, leadReference,
} from '@udyaibase/utils/leads';
import { authRateLimit, checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { humanCheckFailed } from '@/lib/turnstile';
import { isPublicWebUrl } from '@/lib/founder/listing-validation';
import { isBlockedEmailDomain } from '@/lib/security/email-domains';
import { sendEmailFireAndForget } from '@/lib/email/send';

export const dynamic = 'force-dynamic';

/** The largest request we read. The longest valid form is about 12 KB; anything far above that is not a form. */
const MAX_BODY_BYTES = 32_000;
/** The same person sending the same form again inside this window updates their open request instead of adding one. */
const RESEND_WINDOW_MS = 24 * 60 * 60 * 1000;
/** How many different requests one email address may send through one form in that window. */
const MAX_PER_WINDOW = 3;

/**
 * Takes out markup ("<b>", "</script>", "<img …>") and leaves ordinary writing alone: "users < 100 but revenue > costs"
 * and "I <3 this" stay as typed. Everything is shown as plain text and escaped in emails anyway; this is a second guard.
 */
function stripTags(input: string): string {
  // By hand, in one pass per round, with no pattern that a long run of "<" could slow down.
  const isTagStart = (c: string | undefined) => !!c && (c === '/' || c === '!' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z'));
  let out = input;
  for (let round = 0; round < 5; round++) {
    let next = '';
    let i = 0;
    let changed = false;
    while (i < out.length) {
      const open = out.indexOf('<', i);
      if (open === -1) { next += out.slice(i); break; }
      // Not the start of a tag ("< 100", "<3"): keep the character and move on.
      if (!isTagStart(out[open + 1])) { next += out.slice(i, open + 1); i = open + 1; continue; }
      const close = out.indexOf('>', open + 1);
      // No ">" anywhere after this: nothing further can be a tag, so the rest is kept as it is.
      if (close === -1) { next += out.slice(i); break; }
      next += out.slice(i, open);
      i = close + 1;
      changed = true;
    }
    out = next;
    if (!changed) break;
  }
  return out.trim();
}

const bad = (error: string, field?: string, status = 400) => NextResponse.json({ success: false, error, ...(field ? { field } : {}) }, { status });

/**
 * Takes a "Partner with us" or "Feature your story" form and saves it as a lead for the team.
 *
 * In order: a rate limit per visitor, a size cap, a trap field only bots fill, the human check, strict checks on
 * every field (shared with the form), a check that web addresses are real public ones, and the blocked-email list.
 * What people type is stored as plain text and shown as plain text everywhere. Nothing here is ever public.
 */
export async function POST(request: NextRequest) {
  const { success: allowed } = await checkRateLimit(authRateLimit, `lead:${getClientIdentifier(request)}`); // 5 per 15 minutes: room to correct a mistake, none for a script
  if (!allowed) return bad('Too many requests. Please try again in a little while.', undefined, 429);

  // Refuse an oversized request before reading it.
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES * 3) return bad('That form is too large to send.', undefined, 413);
  const raw = await request.text().catch(() => '');
  if (!raw || raw.length > MAX_BODY_BYTES) return bad('That form is too large to send.', undefined, 413);
  let body: Record<string, unknown>;
  try { body = JSON.parse(raw); } catch { return bad('We couldn’t read that form. Please try again.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('We couldn’t read that form. Please try again.');

  // A field people never see. A script that fills every field gives itself away; it is told all went well.
  if (typeof body.company_website === 'string' && body.company_website.trim()) {
    return NextResponse.json({ success: true, reference: 'LD-RECEIVED' });
  }

  const notHuman = await humanCheckFailed(body.turnstileToken);
  if (notHuman) return notHuman;

  let checked: ReturnType<typeof cleanLead>;
  try { checked = cleanLead(body); } catch { return bad('We couldn’t read that form. Please try again.'); }
  if (!checked.ok) return bad(checked.error, checked.field);
  const lead = checked.lead;

  if (await isBlockedEmailDomain(lead.email.split('@')[1] ?? '')) return bad('Please use a different email address.', 'email');
  if (lead.website && !isPublicWebUrl(lead.website)) return bad('Enter a web address like https://yourcompany.com', 'website');
  const links = Array.isArray(lead.details.links) ? lead.details.links : [];
  if (links.some((l) => !isPublicWebUrl(l))) return bad('Each link must be a full web address, like https://example.com', 'links');

  // Stored as plain text: no markup of the sender's own survives.
  const clean = (v: string | null) => (v ? stripTags(v) : null);
  const details = Object.fromEntries(Object.entries(lead.details).map(([k, v]) => [k, Array.isArray(v) ? v : stripTags(v)]));
  const data = {
    name: stripTags(lead.name), email: lead.email, phone: lead.phone, role: clean(lead.role), company: stripTags(lead.company),
    website: lead.website, message: stripTags(lead.message), details, canContact: true,
  };

  let id: string;
  let resent = false;
  try {
    // Nobody signs in to send this form, so an email address proves nothing about who is sending. A second send
    // therefore never changes what the first one said: the very same request is only counted, a different one is
    // kept as its own lead, and one address can add only a few a day.
    const recent = await prisma.lead.findMany({
      where: { kind: lead.kind, email: lead.email, createdAt: { gt: new Date(Date.now() - RESEND_WINDOW_MS) } },
      orderBy: { createdAt: 'desc' }, take: MAX_PER_WINDOW, select: { id: true, status: true, company: true, message: true },
    });
    const same = recent.find((r) => r.company === data.company && r.message === data.message && LEAD_OPEN_STATUSES.some((s) => s === r.status));
    if (same) {
      await prisma.lead.update({ where: { id: same.id }, data: { resubmissions: { increment: 1 } } });
      id = same.id; resent = true;
    } else if (recent.length >= MAX_PER_WINDOW) {
      return bad('You have already sent this form a few times today. We have your earlier requests and will reply by email.', undefined, 429);
    } else {
      id = (await prisma.lead.create({ data: { kind: lead.kind, ...data }, select: { id: true } })).id;
    }
  } catch (e) {
    console.error('[leads] save failed', e instanceof Error ? e.message : e);
    return bad('We couldn’t save that just now. Please try again in a minute.', undefined, 500);
  }

  const reference = leadReference(id);
  const esc = escapeEmailHtml;
  const what = lead.kind === 'PARTNER' ? 'partnership request' : 'story';
  const p = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151">${t}</p>`;

  // To the sender: a receipt, with nothing promised beyond a reply. One per saved request, never for a repeat,
  // so this form cannot be used to send mail again and again to an address.
  if (!resent) sendEmailFireAndForget({
    to: lead.email,
    type: 'lead_received',
    subject: `We received your ${what} (${reference})`,
    html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;color:#111827">
      <h2 style="font-size:20px;margin:0 0 12px">Thanks, ${esc(data.name)}.</h2>
      ${p(`We have your ${what} for <strong>${esc(data.company)}</strong>. Someone from the Udyaibase team will read it and reply to this address.`)}
      ${p(`Your reference is <strong>${reference}</strong>. Quote it if you write to us about this.`)}
      ${p('If you did not send this, you can ignore this email.')}
    </div>`,
  });

  // To the team: who, what, and a link to the admin. The full answers stay in the admin, behind sign-in.
  if (!resent) {
    const adminUrl = (process.env.NEXT_PUBLIC_ADMIN_URL || 'https://admin.udyaibase.com').replace(/\/$/, '');
    const summary = lead.kind === 'PARTNER'
      ? `${PARTNER_TYPES.label[details.partnerType as keyof typeof PARTNER_TYPES.label] ?? ''} · ${BUDGET_RANGES.label[details.budget as keyof typeof BUDGET_RANGES.label] ?? ''}`
      : `${STORY_CHANNELS.label[details.channel as keyof typeof STORY_CHANNELS.label] ?? ''} · ${esc(String(details.headline ?? ''))}`;
    sendEmailFireAndForget({
      to: process.env.ADMIN_DIGEST_EMAIL || 'admin@udyaibase.com',
      type: 'admin_lead_alert',
      subject: `New lead: ${LEAD_KIND_LABEL[lead.kind]} from ${data.company} (${reference})`,
      html: `<div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:560px;color:#111827">
        <h2 style="font-size:18px;margin:0 0 12px">New ${esc(LEAD_KIND_LABEL[lead.kind].toLowerCase())} lead</h2>
        ${p(`<strong>${esc(data.name)}</strong>${data.role ? `, ${esc(data.role)}` : ''} at <strong>${esc(data.company)}</strong>`)}
        ${p(summary)}
        ${p(`<a href="${adminUrl}/leads" style="color:#B4121D;font-weight:600">Open Leads in the admin</a> to read it and reply.`)}
      </div>`,
    });
  }

  return NextResponse.json({ success: true, reference });
}
