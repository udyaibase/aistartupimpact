import { SIGNED_IN_HINT, signedInHintOptions } from '@/lib/auth/signed-in-hint';
import { jwtSecret } from '@/lib/jwt-secret';
import { personNameOr, nameFromEmail } from '@/lib/security/person-name';
import { logWebUserActivity } from '@/lib/user-activity';
import { siteOnboarding, skipSiteOnboardingForPortal } from '@/lib/auth/site-onboarding';
import { NextRequest, NextResponse } from 'next/server';
import { clearOAuthState, readOAuthState } from '@/lib/auth/oauth-state';
import { logFounderSignIn } from '@/lib/founder/activity';
import { secondFactorChallenge } from '@/lib/auth/second-factor';
import { clientIp } from '@/lib/client-ip';
import { sql } from '@/lib/db';
import { SignJWT } from 'jose';
import { randomBytes } from 'crypto';
import { safeReturnPath } from '@/lib/safe-return';
import { isJobSeekerPath, claimApplications } from '@/lib/jobs/candidate-account';

export const dynamic = 'force-dynamic';
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI_USER || 'http://localhost:3000/api/user/auth/google/callback';
const JWT_SECRET = jwtSecret(process.env.USER_JWT_SECRET, 'USER_JWT_SECRET');

function generateId(): string {
  return randomBytes(16).toString('hex');
}

function generateSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
  const random = randomBytes(3).toString('hex');
  return `${base}-${random}`;
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get('code');
    const error = searchParams.get('error');

    if (error) {
      return NextResponse.redirect(new URL('/?error=oauth_cancelled', request.url));
    }

    if (!code) {
      return NextResponse.redirect(new URL('/?error=oauth_failed', request.url));
    }

    // The answer must belong to a sign-in this browser started (see lib/auth/oauth-state.ts).
    const state = readOAuthState(request, '/profile');
    if (!state) {
      return clearOAuthState(NextResponse.redirect(new URL('/auth/login?error=oauth_state', request.url)));
    }

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID || '',
        client_secret: GOOGLE_CLIENT_SECRET || '',
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: 'authorization_code',
      }),
    });

    const tokens = await tokenResponse.json();

    if (!tokens.access_token) {
      console.error('Google OAuth: no access token received');
      return NextResponse.redirect(new URL('/?error=oauth_token_failed', request.url));
    }

    const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    const googleUser = await userInfoResponse.json();
    // The name comes from the Google profile, which its owner types: the one name rule applies to it too.
    if (googleUser.email) googleUser.name = personNameOr(googleUser.name, nameFromEmail(googleUser.email));

    if (!googleUser.email) {
      return NextResponse.redirect(new URL('/?error=oauth_no_email', request.url));
    }
    // Only a Google-verified address may sign in as that email (it decides which account and workspaces open).
    if (googleUser.verified_email === false) {
      return NextResponse.redirect(new URL('/?error=oauth_no_email', request.url));
    }

    const existingUsers = await sql`
      SELECT id, email, name, avatar, slug, "isActive", "onboardingCompleted"
      FROM "WebUser"
      WHERE email = ${googleUser.email.toLowerCase()}
      LIMIT 1
    `;

    let user;
    if (existingUsers.length === 0) {
      const newUserId = generateId();
      const newUserSlug = generateSlug(googleUser.name || googleUser.email.split('@')[0]);

      await sql`
        INSERT INTO "WebUser" (
          id, email, name, slug, avatar, "isActive", "lastLoginAt", "createdAt", "updatedAt"
        ) VALUES (
          ${newUserId},
          ${googleUser.email.toLowerCase()},
          ${googleUser.name || googleUser.email.split('@')[0]},
          ${newUserSlug},
          ${googleUser.picture || null},
          true,
          NOW(),
          NOW(),
          NOW()
        )
      `;

      user = {
        id: newUserId,
        email: googleUser.email.toLowerCase(),
        name: googleUser.name || googleUser.email.split('@')[0],
        avatar: googleUser.picture || null,
        slug: newUserSlug,
        isActive: true,
      };
    } else {
      user = existingUsers[0];
    }

    if (!user.isActive) {
      return NextResponse.redirect(new URL('/?error=account_deactivated', request.url));
    }

    // Google only signs in verified addresses (checked above), so the account now provably owns this email.
    await sql`UPDATE "WebUser" SET "emailVerifiedAt" = COALESCE("emailVerifiedAt", NOW()) WHERE id = ${user.id}`;

    // Signed in from a job page: they're here for jobs, so don't send them through onboarding mid-application.
    if (!user.onboardingCompleted && isJobSeekerPath(safeReturnPath(state))) {
      await sql`UPDATE "WebUser" SET "onboardingCompleted" = true, "primaryIntent" = COALESCE("primaryIntent", 'looking_for_jobs') WHERE id = ${user.id}`;
      user.onboardingCompleted = true;
    }
    if (!user.onboardingCompleted && await skipSiteOnboardingForPortal(user.id, safeReturnPath(state))) user.onboardingCompleted = true;

    // Google proves the first step only: anyone with 2FA on still enters their code. The token goes in the URL
    // fragment, so it never reaches server logs or another site's Referer.
    const challenge = await secondFactorChallenge(user.email);
    if (challenge) {
      const back = safeReturnPath(state);
      return NextResponse.redirect(new URL(`/auth/login?returnTo=${encodeURIComponent(back)}#twofa=${challenge.challengeToken}&type=${challenge.userType}`, request.url));
    }

    // Applications sent with this address before they had an account are theirs from this moment (Google proved it).
    await claimApplications({ id: user.id, email: String(user.email).toLowerCase(), name: user.name, emailVerified: true }).catch(() => 0);

    // A founder who finished founder onboarding isn't asked the site's onboarding questions again.
    user.onboardingCompleted = (await siteOnboarding(user as { id: string; email: string; onboardingCompleted?: boolean })).onboardingCompleted;
    const sessionId = generateId();
    const token = await new SignJWT({
      userId: user.id,
      email: user.email,
      name: user.name,
      sessionId,
      onboardingCompleted: user.onboardingCompleted ?? false,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('7d')
      .sign(JWT_SECRET);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await sql`
      INSERT INTO "WebUserSession" (
        id, "webUserId", "refreshToken", "expiresAt", "ipAddress", "userAgent", "createdAt"
      ) VALUES (
        ${sessionId},
        ${user.id},
        ${token},
        ${expiresAt.toISOString()},
        ${clientIp(request)},
        ${request.headers.get('user-agent') || 'unknown'},
        NOW()
      )
    `;

    await sql`
      UPDATE "WebUser"
      SET "lastLoginAt" = NOW()
      WHERE id = ${user.id}
    `;

    const redirectPath = safeReturnPath(state);
    await logFounderSignIn(googleUser.email, request, 'google');
    await logWebUserActivity({ id: user.id, email: googleUser.email }, 'signed_in', { request, metadata: { method: 'google' } });
    const response = NextResponse.redirect(new URL(redirectPath, request.url));
    response.cookies.set(SIGNED_IN_HINT, '1', signedInHintOptions);
    response.cookies.set('user-token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60,
      path: '/',
    });

    return clearOAuthState(response);
  } catch (error) {
    console.error('Google OAuth callback error:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.redirect(new URL('/?error=oauth_error', request.url));
  }
}
