import { OTP_PROOF_COOKIE, otpProofCookieOptions, otpProofValue } from '@/lib/otp-proof';
import { NextRequest, NextResponse } from "next/server";
import { verifyOtp } from "@/lib/otp";
import { checkRateLimit, getClientIdentifier, authRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const identifier = getClientIdentifier(request);
  const { success } = await checkRateLimit(authRateLimit, identifier);
  if (!success) {
    return NextResponse.json({ success: false, error: "Too many requests." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email : '';
  const code = typeof body?.code === 'string' ? body.code : typeof body?.code === 'number' ? String(body.code) : '';
  const purpose = body?.purpose;
  if (!email || !code) {
    return NextResponse.json({ success: false, error: "Email and code required." }, { status: 400 });
  }

  // Sanitize code: digits only, exactly 6
  const cleanCode = code.replace(/\D/g, "");
  if (cleanCode.length !== 6) {
    return NextResponse.json({ success: false, error: "Code must be 6 digits." }, { status: 400 });
  }

  const result = await verifyOtp(email, cleanCode, typeof purpose === "string" && purpose ? purpose : "signup");

  if (!result.valid) {
    return NextResponse.json({ success: false, error: result.error }, { status: 400 });
  }

  // Proof for this browser only: the next step (creating the account) is accepted only with it.
  const response = NextResponse.json({ success: true, verified: true });
  const proofFor = typeof purpose === "string" && purpose ? purpose : "signup";
  if (proofFor === "signup") response.cookies.set(OTP_PROOF_COOKIE, otpProofValue(email, proofFor), otpProofCookieOptions);
  return response;
}
