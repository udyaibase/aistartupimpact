"use server";

import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@udyaibase/database";
import { Resend } from "resend";
import { generateNewsletterHtml } from "@/lib/newsletter-templates";
import { logAuditEvent, canDelete } from '@/lib/audit-log';
import { signEventUnsubscribeToken } from "@udyaibase/utils/event-campaigns";
import { createHmac } from 'crypto';
import { sectionRoles } from '@/lib/section-access';
import { publicError } from '@/lib/public-error';
import { tooManyShared } from '@/lib/rate-limit';
import { newsletterStore, runNewsletterSend, type BatchResult, type ClaimedCampaign, type PendingCopy } from '@/lib/newsletter-send';

const resend = new Resend(process.env.RESEND_API_KEY);

// Newsletter-specific email configuration
const FROM_EMAIL = process.env.RESEND_NEWSLETTER_EMAIL || "newsletter-noreply@udyaibase.com";
const FROM_NAME = process.env.RESEND_NEWSLETTER_NAME || "Udyaibase Weekly";
const REPLY_TO = process.env.RESEND_REPLY_TO || "hello@udyaibase.com";
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || process.env.WEB_URL || "https://udyaibase.com";

const ALLOWED = sectionRoles('/newsletter-admin');

// ── Stats ────────────────────────────────────────────────────────────────────


/** Preview text goes inside HTML, so escape it like any other text. */
const escapePreview = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function getNewsletterStatsAction() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !ALLOWED.includes(session.user.role))
    return { success: false, error: "Unauthorized" };

  try {
    const [totalRows, activeRows, campaignRows] = await Promise.all([
      prisma.$queryRaw<any[]>`SELECT COUNT(*) as count FROM "NewsletterSubscriber"`,
      prisma.$queryRaw<any[]>`SELECT COUNT(*) as count FROM "NewsletterSubscriber" WHERE "isActive" = true`,
      prisma.$queryRaw<any[]>`
        SELECT
          COUNT(*) as total,
          COALESCE(SUM("uniqueOpens"), 0) as total_opens,
          COALESCE(SUM("uniqueClicks"), 0) as total_clicks,
          COALESCE(SUM("totalSent"), 0) as total_sent
        FROM "NewsletterCampaign" WHERE status = 'SENT'
      `,
    ]);

    const total = Number(totalRows[0]?.count || 0);
    const active = Number(activeRows[0]?.count || 0);
    const sentCount = Number(campaignRows[0]?.total || 0);
    const totalOpens = Number(campaignRows[0]?.total_opens || 0);
    const totalClicks = Number(campaignRows[0]?.total_clicks || 0);
    const totalSent = Number(campaignRows[0]?.total_sent || 0);

    const openRate = totalSent > 0 ? ((totalOpens / totalSent) * 100).toFixed(1) : "0";
    const ctr = totalSent > 0 ? ((totalClicks / totalSent) * 100).toFixed(1) : "0";

    return {
      success: true,
      data: { total, active, sentCount, openRate, ctr },
    };
  } catch (e: any) {
    return { success: false, error: publicError(e) };
  }
}

// ── Campaigns ────────────────────────────────────────────────────────────────

export async function getCampaignsAction() {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !ALLOWED.includes(session.user.role))
    return { success: false, error: "Unauthorized", data: [] };

  try {
    const rows = await prisma.$queryRaw<any[]>`
      SELECT id, subject, "previewText", "contentJson", status, "sentAt"::text AS "sentAt",
             "scheduledAt"::text AS "scheduledAt",
             "totalSent", opens, "uniqueOpens", clicks, "uniqueClicks", unsubscribes, "createdAt"::text AS "createdAt"
      FROM "NewsletterCampaign"
      ORDER BY "createdAt" DESC
    `;
    return { success: true, data: rows };
  } catch (e: any) {
    return { success: false, error: publicError(e), data: [] };
  }
}

export async function saveCampaignAction(payload: {
  id?: string;
  subject: string;
  previewText: string;
  body: string; // HTML body
  scheduledAt?: string;
  templateId?: string;
}) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !sectionRoles('/newsletter-admin').includes(session.user.role))
    return { success: false, error: "Unauthorized" };

  const { id, subject, previewText, body, scheduledAt, templateId } = payload;
  const contentJson = JSON.stringify({ html: body, templateId: templateId || 'modern' });

  try {
    if (id) {
      await prisma.$executeRaw`
        UPDATE "NewsletterCampaign"
        SET subject = ${subject}, "previewText" = ${previewText},
            "contentJson" = ${contentJson}::jsonb,
            "scheduledAt" = ${scheduledAt ? new Date(scheduledAt) : null},
            "updatedAt" = NOW()
        WHERE id = ${id}
      `;

      // Audit log
      await logAuditEvent({
        action: 'UPDATE',
        resourceType: 'NEWSLETTER',
        resourceId: id,
        after: { subject },
      });

      return { success: true, id };
    } else {
      const rows = await prisma.$queryRaw<any[]>`
        INSERT INTO "NewsletterCampaign" (id, subject, "previewText", "contentJson", status, "scheduledAt", "createdAt", "updatedAt")
        VALUES (gen_random_uuid(), ${subject}, ${previewText}, ${contentJson}::jsonb, 'DRAFT', ${scheduledAt ? new Date(scheduledAt) : null}, NOW(), NOW())
        RETURNING id
      `;

      // Audit log
      await logAuditEvent({
        action: 'CREATE',
        resourceType: 'NEWSLETTER',
        resourceId: rows[0]?.id,
        after: { subject },
      });

      return { success: true, id: rows[0]?.id };
    }
  } catch (e: any) {
    return { success: false, error: publicError(e) };
  }
}

export async function deleteCampaignAction(id: string) {
  // Only SUPER_ADMIN can delete
  const { allowed, error } = await canDelete();
  if (!allowed) {
    return { success: false, error: error || 'Unauthorized' };
  }

  try {
    // Capture before state
    const campaign: any[] = await prisma.$queryRaw`SELECT id, subject FROM "NewsletterCampaign" WHERE id = ${id} LIMIT 1`;
    const before = campaign[0] || null;

    await prisma.$executeRaw`DELETE FROM "NewsletterCampaign" WHERE id = ${id}`;

    // Audit log
    await logAuditEvent({
      action: 'DELETE',
      resourceType: 'NEWSLETTER',
      resourceId: id,
      before: before ? { subject: before.subject } : undefined,
    });

    return { success: true };
  } catch (e: any) {
    return { success: false, error: publicError(e) };
  }
}

// ── Send ─────────────────────────────────────────────────────────────────────

/** One run may send for this long; then the page asks for the next run, until everyone has their copy. */
const RUN_MS = 240_000;

/**
 * Send a campaign, or carry on with one that stopped. Each run sends for up to four minutes and reports how many
 * people are left; the page calls again until nobody is. Who has their copy is recorded per person
 * (lib/newsletter-send.ts), so a second press, a second admin or a run that died can never email anyone twice.
 */
export async function sendCampaignAction(id: string) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !sectionRoles('/newsletter-admin').includes(session.user.role))
    return { success: false, error: "Unauthorized" };

  try {
    const before = await prisma.$queryRaw<{ status: string; started: boolean }[]>`
      SELECT status::text AS status, ("sendStartedAt" IS NOT NULL) AS started FROM "NewsletterCampaign" WHERE id = ${id} LIMIT 1
    `;
    if (!before.length) return { success: false, error: "Campaign not found" };
    if (before[0].status === 'SENT') return { success: false, error: "This campaign was already sent" };
    const starting = before[0].status === 'DRAFT' || before[0].status === 'SCHEDULED';
    if (!starting && !before[0].started)
      return { success: false, error: "This campaign began sending before sends were recorded per person, so we can't tell who already has it. Save it as a new campaign to send again." };
    // The bulk-email limit counts campaigns started, not the runs that finish one.
    if (starting) {
      const paused = await tooManyShared(session.user.id, 'bulkEmail');
      if (paused) return { success: false, error: paused };
    }

    const deadline = Date.now() + RUN_MS;
    const outcome = await runNewsletterSend(id, {
      store: newsletterStore,
      overTime: () => Date.now() >= deadline,
      build: (campaign, copy) => buildCopy(campaign, copy),
      send: sendNewsletterBatch,
    });
    if (!outcome.ok) return { success: false, error: "This campaign is being sent right now. Wait a minute and check again." };

    if (outcome.status === 'SENT') {
      await logAuditEvent({
        action: 'PUBLISH',
        resourceType: 'NEWSLETTER',
        resourceId: id,
        after: { totalSent: outcome.sent },
      });
    }
    if (outcome.status === 'FAILED')
      return { success: false, sent: outcome.sent, left: outcome.left, status: outcome.status, error: `Sent to ${outcome.sent}. ${outcome.left} still to go: the email service refused them. Press Continue to try those again.` };
    return { success: true, sent: outcome.sent, left: outcome.left, status: outcome.status };
  } catch (e: any) {
    return { success: false, error: publicError(e) };
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One batch to the email service. A repeat of a batch it already accepted counts as sent; a rate limit is waited out. */
async function sendNewsletterBatch(batch: ReturnType<typeof buildCopy>[], idempotencyKey: string): Promise<BatchResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      const { error } = await resend.batch.send(batch, { idempotencyKey });
      if (!error) return { ok: true };
      const name = String((error as { name?: string }).name ?? '');
      // Same key, already accepted earlier (the run died before it could note that): these people have their copy.
      if (name === 'invalid_idempotent_request') return { ok: true };
      const retry = name === 'rate_limit_exceeded' || name === 'concurrent_idempotent_requests';
      if (!retry || attempt >= 3) return { ok: false, error: publicError(error) };
    } catch (err) {
      if (attempt >= 3) return { ok: false, error: publicError(err) };
    }
    await wait(1000 * (attempt + 1));
  }
}

/** One subscriber's copy. Its links are signed from the time sending started, so a repeated batch is identical. */
function buildCopy(campaign: ClaimedCampaign, sub: PendingCopy) {
  const id = campaign.id;
  const htmlBody = (campaign.contentJson as any)?.html || "";
  const templateId = (campaign.contentJson as any)?.templateId || "modern";
  const unsubToken = signEventUnsubscribeToken(sub.subscriberId, sub.email, Math.floor(new Date(campaign.sendStartedAt).getTime() / 1000));

    // Wrap links with tracking
    const wrapLinksWithTracking = (html: string, email: string, campaignId: string) => {
      return html.replace(
        /<a\s+([^>]*href=["']([^"']+)["'][^>]*)>([^<]*)<\/a>/gi,
        (match, attrs, url, text) => {
          if (url.includes('/api/newsletter/track-click') || url.includes('/unsubscribe') || url.includes('/newsletter/tracking')) {
            return match;
          }
          // Signed so the website follows and counts only links we sent (apps/web/lib/newsletter-link.ts checks it).
          // Without the shared secret the link is left as it is: it still works, it just isn't tracked.
          const secret = process.env.INTERNAL_API_SECRET;
          if (!secret) return match;
          const sig = createHmac('sha256', `${secret}:newsletter-link`).update(`${campaignId}\n${email}\n${url}`).digest('base64url');
          const trackingUrl = `${SITE_URL}/api/newsletter/track-click?c=${encodeURIComponent(campaignId)}&e=${encodeURIComponent(email)}&url=${encodeURIComponent(url)}&label=${encodeURIComponent(text)}&s=${sig}`;
          return `<a ${attrs.replace(/href=["'][^"']+["']/, `href="${trackingUrl}"`)}>${text}</a>`;
        }
      );
    };

    // Build final HTML using the same template as preview
    // trackingOff: the subscriber asked us not to count their opens and clicks, so their copy has plain links and no pixel.
    const buildHtml = (email: string, campaignId: string, unsubToken: string, trackingOff: boolean) => {
      const trackedBody = trackingOff ? htmlBody : wrapLinksWithTracking(htmlBody, email, campaignId);
      // Signed like the click links, so only opens of emails we sent are counted.
      const openSecret = process.env.INTERNAL_API_SECRET;
      const openSig = openSecret ? createHmac('sha256', `${openSecret}:newsletter-link`).update(`${campaignId}\n${email}\nopen`).digest('base64url') : '';
      const trackingPixel = `${SITE_URL}/api/newsletter/track-open?c=${encodeURIComponent(campaignId)}&e=${encodeURIComponent(email)}&s=${openSig}`;
      
      // Use the same template system as the live preview
      const fullHtml = generateNewsletterHtml(templateId, campaign.subject, trackedBody);
      
      // Inject tracking pixel and preview text before closing </body>
      const previewDiv = `<div style="display:none;font-size:1px;color:#f4f7fa;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">${escapePreview(campaign.previewText || campaign.subject)}</div>`;
      const pixel = trackingOff ? '' : `<img src="${trackingPixel}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0" />`;
      // Every copy says that opens and clicks are counted and carries the subscriber's own signed link to change that
      // (DPDP: the choice must be as easy to withdraw as to give). The website checks the signature (newsletter-link.ts).
      const prefSig = openSecret ? createHmac('sha256', `${openSecret}:newsletter-link`).update(`preferences\n${email.toLowerCase()}\ntracking`).digest('base64url') : '';
      const prefUrl = `${SITE_URL}/newsletter/tracking?e=${encodeURIComponent(email.toLowerCase())}&s=${prefSig}`;
      const trackingNote = prefSig
        ? `<p style="margin:16px auto 0;max-width:560px;padding:0 16px;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#6b7280;text-align:center">${trackingOff ? 'We do not count your opens and clicks.' : 'We count opens and clicks to improve this newsletter.'} <a href="${prefUrl}" style="color:#6b7280;text-decoration:underline">${trackingOff ? 'Change this' : 'Stop counting mine'}</a></p>`
        : '';
      
      return fullHtml
        .replace('</body>', `${trackingNote}${pixel}</body>`)
        .replace(/<body([^>]*)>/, `<body$1>${previewDiv}`)
        // The footer's Unsubscribe link: the address (shown on the page) and a signed token that proves the link is ours.
        .replace(/\{\{email\}\}/g, encodeURIComponent(email))
        .replace(/\{\{unsubToken\}\}/g, encodeURIComponent(unsubToken));
    };

    return {
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      replyTo: REPLY_TO,
      to: [sub.email],
      subject: campaign.subject,
      html: buildHtml(sub.email, id, unsubToken, sub.trackingOptOut === true),
      headers: {
        'List-Unsubscribe': `<${SITE_URL}/api/newsletter/unsubscribe?token=${unsubToken}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    };
}

export async function sendTestEmailAction(id: string, testEmail: string) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !sectionRoles('/newsletter-admin').includes(session.user.role))
    return { success: false, error: "Unauthorized" };
  const paused = await tooManyShared(session.user.id, 'testEmail');
  if (paused) return { success: false, error: paused };

  try {
    const campaigns = await prisma.$queryRaw<any[]>`
      SELECT subject, "previewText", "contentJson" FROM "NewsletterCampaign" WHERE id = ${id}
    `;
    if (!campaigns.length) return { success: false, error: "Campaign not found" };

    const campaign = campaigns[0];
    const htmlBody = (campaign.contentJson as any)?.html || "";
    const templateId = (campaign.contentJson as any)?.templateId || "modern";

    // Use the SAME template system as the live preview — no separate HTML
    const fullHtml = generateNewsletterHtml(templateId, campaign.subject, htmlBody)
      .replace(/\{\{email\}\}/g, encodeURIComponent(testEmail))
      .replace(/\{\{unsubToken\}\}/g, encodeURIComponent(signEventUnsubscribeToken('test', testEmail)));

    await resend.emails.send({
      from: `${FROM_NAME} <${FROM_EMAIL}>`,
      replyTo: REPLY_TO,
      to: [testEmail],
      subject: `[TEST] ${campaign.subject}`,
      html: fullHtml,
      headers: {
        'List-Unsubscribe': `<${SITE_URL}/api/newsletter/unsubscribe?token=${signEventUnsubscribeToken('test', testEmail)}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });

    return { success: true };
  } catch (e: any) {
    console.error('Test email error:', e);
    return { success: false, error: publicError(e) };
  }
}
