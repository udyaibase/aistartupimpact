import { verifyUserToken } from '@/lib/user-session';
import { logWebUserActivity } from '@/lib/user-activity';
import { jwtSecret } from '@/lib/jwt-secret';
import { passwordProblem } from "@/lib/password-rules";
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sql } from '@/lib/db';
import bcrypt from 'bcryptjs';
import { setFounderSession } from '@/lib/founder-auth';
import { setAccountPassword } from '@/lib/auth/set-password';
import { confirmAccountPassword } from '@/lib/founder/account';
import { logFounderActivity } from '@/lib/founder/activity';

export const dynamic = 'force-dynamic';

const JWT_SECRET = jwtSecret(process.env.USER_JWT_SECRET, 'USER_JWT_SECRET');

export async function PUT(request: NextRequest) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('user-token')?.value;
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    // Not just a valid signature: the sign-in must still be live, or a signed-out device could change the password.
    const ids = await verifyUserToken(token);
    if (!ids) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { userId, email } = ids;
    if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json({ error: 'New password must be at least 8 characters' }, { status: 400 });
    }
    const pwProblem = passwordProblem(newPassword, email, 'mixed', null); if (pwProblem) return NextResponse.json({ error: pwProblem }, { status: 400 });

    // Get current user
    const users = await sql`
      SELECT "passwordHash" FROM "WebUser" WHERE id = ${userId} LIMIT 1
    `;
    if (users.length === 0) return NextResponse.json({ error: 'User not found' }, { status: 404 });

    const user = users[0];

    // If user has a password, verify current password
    if (user.passwordHash) {
      if (!currentPassword) return NextResponse.json({ error: 'Current password required' }, { status: 400 });
      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) return NextResponse.json({ error: 'Current password is incorrect' }, { status: 401 });
    } else if (!(await confirmAccountPassword(email, currentPassword))) {
      // This record has no password, but the same person's founder or workspace record does, and saving below
      // replaces that one too. So it must be confirmed first: a borrowed session must not be able to set a new
      // password for every portal without knowing the old one.
      return NextResponse.json({ error: currentPassword ? 'Current password is incorrect' : 'Current password required' }, { status: currentPassword ? 401 : 400 });
    }

    // Hash and update
    const newHash = await bcrypt.hash(newPassword, 12);

    const currentSessionId = ids.sessionId ?? undefined;

    // Everywhere it's stored; this device stays signed in, every other one is signed out.
    const founder = await setAccountPassword(email, newHash, { keepWebSessionId: currentSessionId });
    if (founder) {
      await setFounderSession(founder.id, founder.email, founder.name, founder.onboardingCompleted);
      await logFounderActivity(founder.id, 'password_changed', { request });
    }

    await logWebUserActivity({ id: user.id as string, email }, 'password_changed', { request });

    return NextResponse.json({ success: true, message: 'Password updated. Other sessions have been signed out.' });
  } catch (error) {
    console.error('Password change error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
