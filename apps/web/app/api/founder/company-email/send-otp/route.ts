import { NextRequest, NextResponse } from 'next/server';
import { isBlockedEmail } from '@/lib/security/email-domains';
import { checkRateLimit, emailCodeRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { prisma } from '@udyaibase/database';
import { founderApi } from '@/lib/founder/api-session';
import { createOtp } from '@/lib/otp';
import { emailMatchesDomain } from '@/lib/jobs/trust';
import { emailVerificationDomain } from '@/lib/startups/listing-domain';
import { sendEmailFireAndForget } from '@/lib/email/send';
import { isFreeEmailProvider, companyEmailOtpHtml, extractEmailDomain } from '@udyaibase/utils';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  const { success: withinLimit } = await checkRateLimit(emailCodeRateLimit, getClientIdentifier(request));
  if (!withinLimit) return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });

  try {
    const guard = await founderApi();
    if (guard.error) return guard.error;
    const session = guard.session;
    const { companyEmail } = await request.json();

    if (!companyEmail || typeof companyEmail !== 'string' || companyEmail.length > 255 || !companyEmail.includes('@') || !companyEmail.split('@')[1]?.includes('.')) {
      return NextResponse.json({ success: false, error: 'A valid email address is required.' }, { status: 400 });
    }

    const emailLower = companyEmail.toLowerCase().trim();

    if (await isBlockedEmail(emailLower)) {
      return NextResponse.json({ success: false, error: 'Disposable email addresses are not allowed.' }, { status: 400 });
    }

    if (isFreeEmailProvider(emailLower)) {
      return NextResponse.json({ success: false, error: 'Please use your company email address, not a personal email (e.g. Gmail, Yahoo).' }, { status: 400 });
    }

    // The Verified tick means "works at this founder's company": the address must be on the domain they proved
    // at the access gate, or on the website domain of a startup they own. Any other company's domain proves nothing.
    const [me, owned] = await Promise.all([
      prisma.founderUser.findUnique({ where: { id: session.userId }, select: { accessDomain: true, accessVerifiedAt: true } }),
      prisma.startup.findMany({ where: { ownerId: session.userId, deletedAt: null }, select: { websiteUrl: true }, take: 50 }),
    ]);
    const domains = new Set<string>();
    if (me?.accessVerifiedAt && me.accessDomain) domains.add(me.accessDomain.toLowerCase());
    for (const s of owned) { const d = emailVerificationDomain(s.websiteUrl); if (d) domains.add(d); }
    if (![...domains].some((d) => emailMatchesDomain(emailLower, d))) {
      const list = [...domains].slice(0, 3).join(' or ');
      return NextResponse.json({ success: false, error: list ? `Use an email on your company’s domain (${list}).` : 'Add your startup with its website first; the email must be on that domain.' }, { status: 400 });
    }

    const { otp, error } = await createOtp(emailLower, 'company_email_verify');
    if (!otp) {
      return NextResponse.json({ success: false, error: error || 'Failed to send code.' }, { status: 429 });
    }

    await prisma.founderUser.update({
      where: { id: session.userId },
      data: { companyEmail: emailLower, companyEmailVerified: false, companyEmailVerifiedAt: null },
    });

    sendEmailFireAndForget({
      to: emailLower,
      subject: 'Verify your company email — Udyaibase',
      html: companyEmailOtpHtml(session.name, otp),
      type: 'company_email_otp',
    });

    return NextResponse.json({ success: true, message: 'Verification code sent to your company email.' });
  } catch (err: any) {
    console.error('Company email send-otp error:', err);
    return NextResponse.json({ success: false, error: 'Something went wrong.' }, { status: 500 });
  }
}
