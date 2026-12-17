import { createHmac, timingSafeEqual } from 'crypto';
import { jwtSecret } from '@/lib/jwt-secret';

/**
 * Ties "this email passed the code check" to the browser that typed the code.
 *
 * Sign-up is two requests: check the emailed code, then create the account. The second request used to be accepted
 * for anyone who named the email within 30 minutes, so a stranger could slip in between the two steps and create
 * the account with their own password. Now the code check also hands this browser a signed, short-lived cookie,
 * and the account is created only for a request that carries it.
 */
export const OTP_PROOF_COOKIE = 'ub_otp_proof';
export const OTP_PROOF_SECONDS = 30 * 60;

const sign = (email: string, purpose: string, exp: number) =>
  createHmac('sha256', jwtSecret(process.env.NEXTAUTH_SECRET, 'NEXTAUTH_SECRET')).update(`otp-proof|${email.toLowerCase()}|${purpose}|${exp}`).digest('hex');

/** The cookie value to set after a correct code. */
export function otpProofValue(email: string, purpose: string, now = Date.now()): string {
  const exp = Math.floor(now / 1000) + OTP_PROOF_SECONDS;
  return `${exp}.${sign(email, purpose, exp)}`;
}

/** Is this cookie value a proof for this email and purpose, made here and not yet expired? */
export function otpProofValid(value: string | undefined | null, email: string, purpose: string, now = Date.now()): boolean {
  if (!value || typeof value !== 'string' || value.length > 200) return false;
  const dot = value.indexOf('.');
  const exp = Number(value.slice(0, dot));
  if (dot <= 0 || !Number.isInteger(exp) || exp * 1000 < now) return false;
  const given = Buffer.from(value.slice(dot + 1));
  const want = Buffer.from(sign(email, purpose, exp));
  return given.length === want.length && timingSafeEqual(given, want);
}

export const otpProofCookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/', maxAge: OTP_PROOF_SECONDS,
};
