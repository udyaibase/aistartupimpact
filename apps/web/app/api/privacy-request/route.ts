import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { PRIVACY_KIND_LABEL, REPLY_DAYS, replyDueDate, validatePrivacyRequest } from '@udyaibase/utils/privacy-requests';
import { checkRateLimit, getClientIdentifier, strictRateLimit } from '@/lib/rate-limit';
import { humanCheckFailed } from '@/lib/turnstile';
import { sendEmailFireAndForget } from '@/lib/email/send';

export const dynamic = 'force-dynamic';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * A person's request about their own data (DPDP): a copy, a correction, erasure, withdrawing consent, a complaint,
 * or naming a nominee. Saved with its reply date and handled by staff, who confirm the person's identity before
 * acting. Nothing about any account is revealed or changed here, so a request in someone else's name does no harm.
 */
export async function POST(request: NextRequest) {
  try {
    const { success } = await checkRateLimit(strictRateLimit, `privacy-request:${getClientIdentifier(request)}`);
    if (!success) return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });

    const body = await request.json().catch(() => ({}));
    const notHuman = await humanCheckFailed(body.turnstileToken);
    if (notHuman) return notHuman;

    const checked = validatePrivacyRequest(body);
    if (!checked.ok) return NextResponse.json({ success: false, error: checked.error, field: checked.field }, { status: 400 });
    const d = checked.data;

    const id = crypto.randomUUID();
    const reference = `PR-${id.slice(0, 8).toUpperCase()}`;
    const dueAt = replyDueDate();
    await prisma.privacyRequest.create({ data: { id, ...d, dueAt } });

    const due = dueAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    sendEmailFireAndForget({
      to: d.email,
      subject: `We received your privacy request (${reference})`,
      html: `<div style="font-family: sans-serif; max-width: 600px;">
        <p>Hi ${esc(d.name)},</p>
        <p>We received your request: <strong>${PRIVACY_KIND_LABEL[d.kind]}</strong>. Your reference is <strong>${reference}</strong>.</p>
        <p>We will reply by <strong>${due}</strong> (within ${REPLY_DAYS} days). Before we change or share anything we will confirm it is really you, by writing to this email address.</p>
        <p>If you did not make this request, you can ignore this email: nothing has been changed.</p>
        <p>If you are not satisfied with our reply, you may complain to the Data Protection Board of India.</p>
        <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 24px 0;" />
        <p style="color: #888; font-size: 13px;">Grievance Officer, Udyaibase Technologies Pvt Ltd · privacy@udyaibase.com</p>
      </div>`,
      from: process.env.RESEND_FROM_EMAIL || 'noreply@udyaibase.com',
    });
    sendEmailFireAndForget({
      to: process.env.PRIVACY_INBOX_EMAIL || 'privacy@udyaibase.com',
      subject: `Privacy request ${reference}: ${PRIVACY_KIND_LABEL[d.kind]} (reply by ${due})`,
      html: `<p>A new privacy request is waiting in the admin under Privacy requests.</p><p>Reference ${reference}. Reply by ${due}.</p>`,
      from: process.env.RESEND_FROM_EMAIL || 'noreply@udyaibase.com',
    });

    return NextResponse.json({ success: true, reference, dueAt: dueAt.toISOString() });
  } catch (error) {
    console.error('[privacy-request]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ success: false, error: 'We couldn’t save your request. Please try again, or email privacy@udyaibase.com.' }, { status: 500 });
  }
}
