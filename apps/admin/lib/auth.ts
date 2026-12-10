import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import { UserRole } from "@prisma/client";
import { prisma } from "@udyaibase/database";
import { randomUUID } from "crypto";
import { verifyTwoFactorProof } from "@/lib/two-factor";

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
/** How often an open session re-reads its 2FA state and the org-wide 2FA requirement. */
const TWO_FACTOR_REFRESH_MS = 5 * 60 * 1000;

async function isOrgWide2FARequired(): Promise<boolean> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ value: string }>>(
      `SELECT value::text FROM "SiteSetting" WHERE key = $1 LIMIT 1`,
      "require2FA"
    );
    if (rows.length === 0) return false;
    try { return JSON.parse(rows[0].value) === true; } catch { return false; }
  } catch {
    return false;
  }
}

/** True while a signed-in admin still has to enter a 2FA code, or has to set 2FA up before using the admin. */
export function sessionOwesTwoFactor(s: { twoFactorEnabled?: boolean; twoFactorVerified?: boolean; require2FA?: boolean }): boolean {
  return (!!s.twoFactorEnabled && !s.twoFactorVerified) || (!!s.require2FA && !s.twoFactorEnabled);
}

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID || "",
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google" && user.email) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { email: user.email },
            select: {
              id: true, role: true, slug: true, email: true,
              failedLoginAttempts: true, lockedUntil: true, isActive: true, twoFactorEnabled: true,
            },
          });

          // Every sign-in attempt, allowed or not, goes on the audit log.
          const { logAuditEvent } = await import("@/lib/audit-log");
          if (!dbUser) {
            await recordFailedAttempt(user.email);
            // Someone who is not staff tried the admin's door: there is no staff member to attach it to.
            await logAuditEvent({ noActor: true, action: "LOGIN_FAILED", resourceType: "STAFF_SESSION", after: { email: user.email.toLowerCase().slice(0, 254), reason: "not a staff account" } });
            return false;
          }

          if (!dbUser.isActive) {
            await logAuditEvent({ actorId: dbUser.id, action: "LOGIN_BLOCKED", resourceType: "STAFF_SESSION", after: { reason: "account is deactivated" } });
            return false;
          }

          if (dbUser.lockedUntil && dbUser.lockedUntil > new Date()) {
            await logAuditEvent({ actorId: dbUser.id, action: "LOGIN_BLOCKED", resourceType: "STAFF_SESSION", after: { reason: "account is locked", until: dbUser.lockedUntil.toISOString() } });
            return `/login?error=locked&until=${dbUser.lockedUntil.toISOString()}`;
          }

          // With 2FA on, the counter tracks wrong codes — only a correct code clears it (or a sign-in would
          // hand out a fresh set of guesses).
          if (dbUser.failedLoginAttempts > 0 && !dbUser.twoFactorEnabled) {
            await prisma.user.update({
              where: { id: dbUser.id },
              data: { failedLoginAttempts: 0, lockedUntil: null },
            });
          }

          await prisma.user.update({
            where: { id: dbUser.id },
            data: { lastLoginAt: new Date() },
          });
          await logAuditEvent({ actorId: dbUser.id, action: "LOGIN", resourceType: "STAFF_SESSION", after: { method: "google", twoStep: dbUser.twoFactorEnabled ? "code still required" : "not enabled" } });

          return true;
        } catch {
          return false;
        }
      }
      return false;
    },
    async jwt({ token, user, trigger, session }) {
      const emailToLookup = user?.email || token?.email;
      const now = Date.now();

      // One id per sign-in; the 2FA proof is bound to it. Sessions from before this existed get one now.
      if (user || !token.sid) token.sid = randomUUID();

      const due = !token.twoFactorCheckedAt || now - (token.twoFactorCheckedAt as number) > TWO_FACTOR_REFRESH_MS;
      if (emailToLookup && (user || trigger === "update" || due)) {
        const dbUser = await prisma.user.findUnique({
          where: { email: emailToLookup as string },
          select: { id: true, role: true, slug: true, twoFactorEnabled: true, isActive: true },
        });
        // Access ends within one refresh (5 minutes) when the account is deactivated or deleted, not when the
        // 8-hour session runs out. A revoked token carries no role, so every role check fails too.
        token.revoked = !dbUser || dbUser.isActive === false;
        if (token.revoked) {
          (token as Record<string, unknown>).role = undefined;
        } else if (dbUser) {
          const wasEnabled = token.twoFactorEnabled === true;
          token.id = dbUser.id;
          token.role = dbUser.role;
          token.slug = dbUser.slug;
          token.twoFactorEnabled = dbUser.twoFactorEnabled;

          if (!dbUser.twoFactorEnabled) {
            token.twoFactorVerified = true; // nothing to verify
          } else if (user || !wasEnabled) {
            // New sign-in, or 2FA was switched on since this session started: a code is owed.
            token.twoFactorVerified = false;
          }
        }
        token.require2FA = await isOrgWide2FARequired();
        token.twoFactorCheckedAt = now;
      }

      // The browser can send anything to update(); only a server-signed proof for this user + sign-in counts.
      if (trigger === "update" && session?.twoFactorProof && token.twoFactorEnabled) {
        if (verifyTwoFactorProof(session.twoFactorProof, token.id, token.sid)) {
          token.twoFactorVerified = true;
        }
      }

      token.lastActivity = now;
      return token;
    },
    async session({ session, token }) {
      if (token && session.user) {
        (session as any).revoked = token.revoked === true;
        session.user.id = token.id as string;
        session.user.slug = token.slug as string;
        const twoFactorEnabled = token.twoFactorEnabled ?? false;
        const twoFactorVerified = token.twoFactorVerified ?? !token.twoFactorEnabled;
        const require2FA = token.require2FA ?? false;
        (session as any).twoFactorEnabled = twoFactorEnabled;
        (session as any).twoFactorVerified = twoFactorVerified;
        (session as any).require2FA = require2FA;
        // Until the second sign-in step is done, the session carries no role. Every role check then fails, whichever
        // way a handler reads the session: many actions call getServerSession themselves and check only the role,
        // and a server action can be posted to a path the middleware does not cover (/login, /verify-2fa).
        // The 2FA endpoints themselves read `pendingRole` (lib/api-auth.ts, allowPending2FA).
        const pending = sessionOwesTwoFactor({ twoFactorEnabled, twoFactorVerified, require2FA });
        session.user.role = (pending ? undefined : token.role) as UserRole;
        (session as any).pendingRole = pending ? token.role : undefined;
      }
      return session;
    },
  },
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
  },
  secret: process.env.NEXTAUTH_SECRET,
};

async function recordFailedAttempt(email: string) {
  try {
    const dbUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, failedLoginAttempts: true },
    });
    if (!dbUser) return;

    const attempts = dbUser.failedLoginAttempts + 1;
    const data: any = { failedLoginAttempts: attempts };
    if (attempts >= LOCKOUT_THRESHOLD) {
      data.lockedUntil = new Date(Date.now() + LOCKOUT_DURATION_MS);
    }
    await prisma.user.update({ where: { id: dbUser.id }, data });
  } catch {}
}
