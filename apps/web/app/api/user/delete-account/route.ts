import { NextRequest, NextResponse } from 'next/server';
import { logWebUserActivity } from '@/lib/user-activity';
import { prisma } from '@udyaibase/database';
import { confirmAccountAction } from '@/lib/founder/account';
import { endAccountSessions } from '@/lib/auth/sessions';
import { eraseFounderAccount } from '@/lib/founder/erasure';
import { erasePersonByEmail } from '@/lib/privacy/erase-by-email';
import { getUserSession } from '@/lib/user-session';
import { cookies } from 'next/headers';
import { checkRateLimit, getClientIdentifier, strictRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function DELETE(request: NextRequest) {
  try {
    const identifier = getClientIdentifier(request);
    const { success } = await checkRateLimit(strictRateLimit, identifier);
    if (!success) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });

    const session = await getUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as { password?: unknown; otpToken?: unknown; code?: unknown };

    const user = await prisma.webUser.findUnique({
      where: { id: session.id },
      select: { id: true, email: true, passwordHash: true },
    });

    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    // The password, or for an account without one (Google sign-in) a code emailed to them.
    const confirmed = await confirmAccountAction({ userId: user.id, email: user.email }, body, 'delete');
    if (!confirmed.ok) return NextResponse.json({ success: false, error: confirmed.error }, { status: 401 });

    // End this person's sessions on every device before the records go.
    await endAccountSessions(user.email).catch(() => {});

    // One person, one erasure: deleting from Profile also erases their founder account.
    const founder = await prisma.founderUser.findUnique({ where: { email: user.email.toLowerCase() }, select: { id: true } });
    if (founder) await eraseFounderAccount(founder.id);

    // Everything else that is about this person, found by their email: applications, event registrations, alerts
    // and mailing-list entries. Before the account row goes, so records linked to it are still found.
    const erased = await erasePersonByEmail(user.email, user.id);

    await prisma.webUser.deleteMany({ where: { id: user.id } });

    // The one record that must outlive the account: that it was deleted, when, at the person's own request, and
    // how it was confirmed. It holds the email only as a fingerprint (lib/user-activity).
    await logWebUserActivity({ id: user.id, email: user.email }, 'account_deleted', {
      request,
      metadata: { requestedBy: 'the account holder', confirmedWith: typeof body?.password === 'string' && body.password ? 'password' : 'emailed code', founderAccountErased: !!founder, applicationsErased: erased.applications, registrationsErased: erased.registrations, subscriptionsRemoved: erased.subscriptions },
    });

    const cookieStore = await cookies();
    (await cookieStore).delete('user-token');
    (await cookieStore).delete('unified_session');
    (await cookieStore).delete('founder-token');

    return NextResponse.json({ success: true, message: 'Account deleted successfully' });
  } catch (error) {
    console.error('Error deleting user account:', error);
    return NextResponse.json({ success: false, error: 'Failed to delete account' }, { status: 500 });
  }
}
