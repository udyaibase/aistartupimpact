import { NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { accountHasPassword, confirmAccountPassword } from '@/lib/founder/account';
import { generateOTP, verifyOTP } from '@/lib/action-otp';
import { checkRateLimit, emailCodeRateLimit, twoFactorRateLimit } from '@/lib/rate-limit';
import { sendEmailFireAndForget } from '@/lib/email/send';
import { accountActionOtpHtml, twoStepTurnedOnHtml } from '@udyaibase/utils';
import {
  decryptSecret, encryptSecret, generateBackupCodes, generateQRCode, generateTOTPSecret,
  hashBackupCodes, verifyBackupCode, verifyTOTPToken,
} from '@/lib/two-factor';

/**
 * Two-factor sign-in is one setting per person, stored once by email. Profile, Founder Settings and Event Host
 * settings are all windows onto this record, and every sign-in checks it. The old per-account columns are unused.
 */
const key = (email: string) => email.trim().toLowerCase();

export async function isTwoFactorOn(email: string): Promise<boolean> {
  const row = await prisma.accountTwoFactor.findUnique({ where: { email: key(email) }, select: { enabled: true } });
  return !!row?.enabled;
}

/** Checks a code or a backup code. A backup code works once. */
export async function verifyAccountCode(email: string, token: string, isBackupCode = false): Promise<boolean> {
  const row = await prisma.accountTwoFactor.findUnique({ where: { email: key(email) } });
  if (!row?.enabled || !row.secret) return false;
  if (!isBackupCode) return verifyTOTPToken(token, decryptSecret(row.secret));
  const index = await verifyBackupCode(token, row.backupCodes);
  if (index < 0) return false;
  const remaining = [...row.backupCodes];
  remaining.splice(index, 1);
  await prisma.accountTwoFactor.update({ where: { email: row.email }, data: { backupCodes: remaining } });
  return true;
}

/** Status for any settings page. */
export async function twoFactorStatusResponse(email: string) {
  return NextResponse.json({ success: true, enabled: await isTwoFactorOn(email), hasPassword: await accountHasPassword(key(email)) });
}

/** The action name the emailed setup code is tied to (a code for anything else is refused here). */
const SETUP_ACTION = 'two_factor_setup';

type SetupBody = { action?: string; token?: string; password?: unknown; otpToken?: unknown; code?: unknown };
const refuse = (error: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ success: false, error, ...extra }, { status });

/**
 * Setup for any settings page.
 *
 * `generate` starts it and hands back the secret and QR code. A signed-in browser alone is not enough for that:
 * whoever holds the secret can turn two-step sign-in on and lock the owner out, so the caller must first prove
 * they are the account holder. With a password on file, that password. Without one (Google sign-in), a 6-digit
 * code emailed to them, asked for with `request-code`. When proof is missing or wrong the answer says which kind
 * is needed (`needs`), so the screen can ask for it.
 *
 * `verify` proves the authenticator app works and turns it on; the owner is then told by email.
 */
export async function twoFactorSetupResponse(email: string, body: SetupBody) {
  const address = key(email);

  if (body.action === 'request-code') {
    if (await accountHasPassword(address)) return refuse('Confirm with your password instead.', 400, { needs: 'password' });
    const { success } = await checkRateLimit(emailCodeRateLimit, `2fa-setup-code:${address}`);
    if (!success) return refuse('Too many codes requested. Try again in a few minutes.', 429);
    const { code, token } = generateOTP(address, SETUP_ACTION);
    sendEmailFireAndForget({ to: address, subject: 'Your Udyaibase security code', html: accountActionOtpHtml('turn on two-step sign-in', code), type: 'account_otp' });
    return NextResponse.json({ success: true, otpToken: token });
  }

  if (body.action === 'generate') {
    const existing = await prisma.accountTwoFactor.findUnique({ where: { email: address }, select: { enabled: true } });
    if (existing?.enabled) return refuse('Two-factor sign-in is already on.', 400);

    const hasPassword = await accountHasPassword(address);
    const needs = hasPassword ? 'password' : 'code';
    const gaveProof = hasPassword ? typeof body.password === 'string' && body.password.length > 0 : typeof body.otpToken === 'string' && typeof body.code === 'string';
    if (!gaveProof) return refuse(hasPassword ? 'Enter your password to continue.' : 'Enter the code we emailed you.', 401, { needs });
    // Guesses are counted per account, so the password or the code cannot be tried again and again.
    const { success } = await checkRateLimit(twoFactorRateLimit, `2fa-setup:${address}`);
    if (!success) return refuse('Too many attempts. Try again in 30 minutes.', 429);
    if (hasPassword) {
      if (!(await confirmAccountPassword(address, body.password))) return refuse('Incorrect password', 401, { needs });
    } else {
      const check = verifyOTP(String(body.otpToken), String(body.code), address, SETUP_ACTION);
      if (!check.valid) return refuse(check.error ?? 'Incorrect code', 401, { needs });
    }

    const { secret, otpauthUrl } = generateTOTPSecret(address);
    const qrCode = await generateQRCode(otpauthUrl);
    const encrypted = encryptSecret(secret);
    await prisma.accountTwoFactor.upsert({
      where: { email: address },
      create: { email: address, secret: encrypted, updatedAt: new Date() },
      update: { secret: encrypted, updatedAt: new Date() },
    });
    return NextResponse.json({ success: true, qrCode, secret });
  }

  if (body.action === 'verify') {
    if (!body.token || body.token.length !== 6) return refuse('Enter a 6-digit code', 400);
    const row = await prisma.accountTwoFactor.findUnique({ where: { email: address } });
    if (!row?.secret) return refuse('Start setup again.', 400);
    if (row.enabled) return refuse('Two-factor sign-in is already on.', 400);
    if (!verifyTOTPToken(body.token, decryptSecret(row.secret))) return refuse('Invalid verification code', 400);
    const backupCodes = generateBackupCodes(10);
    await prisma.accountTwoFactor.update({
      where: { email: address },
      data: { enabled: true, backupCodes: await hashBackupCodes(backupCodes), updatedAt: new Date() },
    });
    // The owner hears about it by email, so a setup they did not do is noticed at once.
    sendEmailFireAndForget({ to: address, subject: 'Two-step sign-in is now on', html: twoStepTurnedOnHtml(), type: 'security_notice' });
    return NextResponse.json({ success: true, backupCodes, message: '2FA enabled successfully' });
  }

  return refuse('Invalid action', 400);
}

/** Turning it off needs the password (when the account has one) and a current code or backup code. */
export async function twoFactorDisableCheck(email: string, body: { token?: string; password?: string; isBackupCode?: boolean }): Promise<{ ok: true } | { ok: false; response: NextResponse; wrongCode?: boolean }> {
  const fail = (error: string, status = 400, wrongCode = false) => ({ ok: false as const, response: NextResponse.json({ success: false, error }, { status }), wrongCode });
  if (!(await isTwoFactorOn(email))) return fail('Two-factor sign-in is not on.');
  if (!body.token) return fail('Verification code is required');
  if (!(await confirmAccountPassword(key(email), body.password))) return fail('Incorrect password', 401);
  if (!(await verifyAccountCode(email, body.token, !!body.isBackupCode))) return fail('Invalid verification code', 400, true);
  return { ok: true };
}

export async function turnOffTwoFactor(email: string): Promise<void> {
  await prisma.accountTwoFactor.deleteMany({ where: { email: key(email) } });
}

/** Keeps the setting when someone changes their email address. */
export async function moveTwoFactor(oldEmail: string, newEmail: string): Promise<void> {
  await prisma.accountTwoFactor.updateMany({ where: { email: key(oldEmail) }, data: { email: key(newEmail) } });
}
