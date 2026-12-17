import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIdentifier, rateLimitMessage, retryAfterHeaders, strictRateLimit } from '@/lib/rate-limit';
import { EMAIL_SHAPE, HOST_MESSAGE, hostOfEvent, sendHostMessage } from '@/lib/events/host-follow';
import { getUserSession } from '@/lib/user-session';

export const dynamic = 'force-dynamic';

/** "Contact host" on the public event page: the message is emailed to the host with the visitor as the reply-to. */
export async function POST(request: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  const { success, reset } = await checkRateLimit(strictRateLimit, `host-contact:${getClientIdentifier(request)}`);
  if (!success) return NextResponse.json({ success: false, error: rateLimitMessage(reset) }, { status: 429, headers: retryAfterHeaders(reset) });
  const body = await request.json().catch(() => ({}));
  // Bots fill every field; people never see this one.
  if (typeof body?.website === 'string' && body.website.trim()) return NextResponse.json({ success: true });

  // Signed in: the message goes out under the account's own name and address, whatever the request says.
  const me = await getUserSession();
  const name = String((me?.name || body?.name) ?? '').replace(/\s+/g, ' ').trim().slice(0, HOST_MESSAGE.nameMax);
  const email = String((me?.email || body?.email) ?? '').trim().toLowerCase().slice(0, 200);
  const message = String(body?.message ?? '').trim().slice(0, HOST_MESSAGE.max);
  if (name.length < 2) return NextResponse.json({ success: false, field: 'name', error: 'Enter your name.' }, { status: 400 });
  if (!EMAIL_SHAPE.test(email)) return NextResponse.json({ success: false, field: 'email', error: 'Enter a valid email address.' }, { status: 400 });
  if (message.length < HOST_MESSAGE.min) return NextResponse.json({ success: false, field: 'message', error: `Write at least ${HOST_MESSAGE.min} characters.` }, { status: 400 });

  const event = await hostOfEvent(slug);
  if (!event) return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
  // One sender can't write to the same host over and over.
  const perSender = await checkRateLimit(strictRateLimit, `host-contact-from:${email}:${event.organizer.id}`);
  if (!perSender.success) return NextResponse.json({ success: false, error: rateLimitMessage(perSender.reset) }, { status: 429, headers: retryAfterHeaders(perSender.reset) });

  const sent = await sendHostMessage({ event, host: event.organizer, name, email, message });
  if (!sent.success) return NextResponse.json({ success: false, error: 'Couldn’t send your message. Please try again.' }, { status: 502 });
  return NextResponse.json({ success: true });
}
