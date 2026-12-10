import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { newsletterLinkValid } from '@/lib/newsletter-link';
import { apiRateLimit, checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * A subscriber's choice about open and click counting (DPDP: tracking tied to a person must be a choice that is
 * as easy to withdraw as to give). The link in each newsletter's footer is signed for that subscriber, so only
 * they (or someone holding their email) can change it, with no sign-in. POST only: an email scanner that
 * pre-loads links must not change anyone's choice.
 */
export async function POST(request: NextRequest) {
  const { success } = await checkRateLimit(apiRateLimit, `newsletter-tracking:${getClientIdentifier(request)}`);
  if (!success) return NextResponse.json({ success: false, error: 'Too many requests. Try again in a minute.' }, { status: 429 });

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
  const signature = typeof body.signature === 'string' ? body.signature : null;
  if (!email || !newsletterLinkValid('preferences', email, 'tracking', signature)) {
    return NextResponse.json({ success: false, error: 'This link is not valid any more. Use the link in your latest newsletter.' }, { status: 400 });
  }
  const off = body.tracking === 'off';
  try {
    const done = await prisma.newsletterSubscriber.updateMany({
      where: { email: { equals: email, mode: 'insensitive' } },
      data: { trackingOptOut: off, trackingOptOutAt: off ? new Date() : null },
    });
    if (!done.count) return NextResponse.json({ success: false, error: 'We could not find a subscription for this address.' }, { status: 404 });
    return NextResponse.json({ success: true, tracking: off ? 'off' : 'on' });
  } catch (error) {
    console.error('[newsletter-tracking]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ success: false, error: 'We couldn’t save your choice. Please try again.' }, { status: 500 });
  }
}
