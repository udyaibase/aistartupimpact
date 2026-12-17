import { NextRequest, NextResponse } from "next/server";
import { watchForProbe } from '@/lib/security/probe-watch';
import { cleanPersonName, personNameProblem } from '@/lib/security/person-name';
import { isBlockedEmail } from '@/lib/security/email-domains';
import { passwordProblem } from "@/lib/password-rules";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { prisma } from "@udyaibase/database";
import { createUnifiedSession, hashPassword, generateToken } from "@/lib/unified-auth";
import { checkRateLimit, getClientIdentifier, authRateLimit } from "@/lib/rate-limit";
import { consumeVerifiedOtp } from "@/lib/otp";
import { OTP_PROOF_COOKIE, otpProofValid } from "@/lib/otp-proof";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const identifier = getClientIdentifier(request);
  const { success } = await checkRateLimit(authRateLimit, identifier);
  if (!success) return NextResponse.json({ success: false, error: "Too many attempts." }, { status: 429 });

  const body = await request.json();
  const { email, password } = body;
  const nameProblem = personNameProblem(body.name);
  if (nameProblem) {
    watchForProbe({ who: typeof email === 'string' ? email : 'sign-up', where: 'a sign-up name', texts: [typeof body.name === 'string' ? body.name : null], throttleBy: `ip:${identifier}` });
    return NextResponse.json({ success: false, error: nameProblem }, { status: 400 });
  }
  const name = cleanPersonName(body.name);
  if (!body.turnstileToken) {
    return NextResponse.json({ success: false, error: "CAPTCHA verification required. Please complete the challenge." }, { status: 403 });
  }
  const isHuman = await verifyTurnstileToken(body.turnstileToken);
  if (!isHuman) {
    return NextResponse.json({ success: false, error: "Human verification failed. Please try again." }, { status: 403 });
  }
  if (!name || !email || !password) return NextResponse.json({ success: false, error: "All fields required." }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ success: false, error: "Password min 8 characters." }, { status: 400 });
  const pwProblem = passwordProblem(password, email, 'mixed', name); if (pwProblem) return NextResponse.json({ success: false, error: pwProblem }, { status: 400 });
  if (typeof email !== 'string' || email.length > 255 || !email.includes('@') || !email.split('@')[1]?.includes('.')) return NextResponse.json({ success: false, error: "Invalid email." }, { status: 400 });
  if (await isBlockedEmail(email)) return NextResponse.json({ success: false, error: "Disposable email addresses are not allowed. Please use a permanent email." }, { status: 400 });

  const existing = await prisma.unifiedUser.findUnique({ where: { email } });
  if (existing) return NextResponse.json({ success: false, error: "Account already exists. Try signing in." }, { status: 409 });

  // Same rule as the live signup: the email must have passed the emailed-code check first.
  // ...and in this browser (the code check left a signed cookie here), so nobody else can finish the sign-up.
  if (!otpProofValid(request.cookies.get(OTP_PROOF_COOKIE)?.value, email, "signup") || !(await consumeVerifiedOtp(email, "signup"))) {
    return NextResponse.json({ success: false, error: "Please verify your email with the code we sent first." }, { status: 403 });
  }

  const passwordHash = await hashPassword(password);
  const verifyToken = generateToken();

  const user = await prisma.unifiedUser.create({
    data: { email, name, passwordHash, emailVerified: true, verifyToken },
  });

  await createUnifiedSession(user.id, "direct");

  return NextResponse.json({ success: true, message: "Account created." });
}
