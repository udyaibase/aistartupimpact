import { createHmac } from 'crypto';
import { prisma } from '@udyaibase/database';
import { emailDomain, emailMatchesDomain, isFreeMailDomain } from '@/lib/jobs/trust';
import { emailVerificationDomain } from '@/lib/startups/listing-domain';
import { isBlockedEmailDomain } from '@/lib/security/email-domains';
import { isPublicWebUrl } from '@/lib/founder/listing-validation';

/**
 * The founder portal's access gate. Nobody uses the portal (pages, API routes, server actions) until they have
 * proven they control a company domain:
 *
 *   1. a 6-digit code sent to a work email on that domain (the normal way), or
 *   2. a DNS TXT record on that domain (for companies with no mailbox on it).
 *
 * The proof is stamped on FounderUser.accessVerifiedAt; lib/founder-auth.ts refuses a session without it.
 * This proves control of a domain, not that the company is real: every new startup is still reviewed by staff.
 */

export const ACCESS_CODE_PURPOSE = 'founder_access';

export type AccessDomainResult = { ok: true; domain: string } | { ok: false; error: string };

/** The company domain behind what the founder typed as their website, or why it can't be used. */
export async function accessDomainFor(input: unknown): Promise<AccessDomainResult> {
  const raw = String(input ?? '').trim().slice(0, 300);
  if (!raw) return { ok: false, error: 'Enter your company’s website.' };
  if (/[\s<>"'\\]/.test(raw)) return { ok: false, error: 'Enter a web address like https://yourcompany.com' };
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  if (!isPublicWebUrl(url)) return { ok: false, error: 'Enter a web address like https://yourcompany.com' };
  const domain = emailVerificationDomain(url);
  if (!domain) {
    return { ok: false, error: 'That address is a page on a shared platform (for example LinkedIn, Notion or Vercel), so it can’t prove a company. Enter your company’s own domain.' };
  }
  if (isFreeMailDomain(domain)) return { ok: false, error: 'That is an email provider, not a company website. Enter your company’s own domain.' };
  if (await isBlockedEmailDomain(domain)) return { ok: false, error: 'This domain can’t be used on Udyaibase. Contact support if you think that’s a mistake.' };
  return { ok: true, domain };
}

/** The value of the DNS TXT record this founder adds to this domain. Different for every founder and domain. */
export function accessDnsToken(founderId: string, domain: string): string {
  const secret = process.env.FOUNDER_JWT_SECRET;
  if (!secret) throw new Error('FOUNDER_JWT_SECRET is not set');
  const digest = createHmac('sha256', secret).update(`founder-access:${founderId}:${domain.toLowerCase()}`).digest('hex');
  return `ub_${digest.slice(0, 32)}`;
}

/** Why this address can't receive the code for this domain, or null when it can. */
export async function workEmailProblem(email: string, domain: string): Promise<string | null> {
  const d = emailDomain(email);
  if (!d || email.length > 254 || /[\s<>"'\\,;]/.test(email)) return 'Enter a valid work email.';
  if (isFreeMailDomain(d)) return `Use your work email at ${domain}, not a personal address.`;
  if (!emailMatchesDomain(email, domain)) return `The email must be on ${domain}, your company’s domain.`;
  if (await isBlockedEmailDomain(d)) return 'This email domain can’t be used on Udyaibase.';
  return null;
}

/** Stamp the proof. With the work-email method the address also becomes the founder's verified company email. */
/** How long a work-email code entered at the gate also counts as proof for a new listing on the same domain. */
export const GATE_PROOF_REUSE_DAYS = 30;

/**
 * The work email that proved `domain` at the access gate, if that proof can stand in for a listing's own
 * verification: same domain exactly, proven by an emailed code (not DNS: a listing's DNS check looks for its own
 * record), within the last GATE_PROOF_REUSE_DAYS, and the email itself is on the domain. Otherwise null.
 */
export async function gateProofFor(founderId: string, domain: string, now: Date = new Date()): Promise<string | null> {
  const me = await prisma.founderUser.findUnique({
    where: { id: founderId },
    select: { accessVerifiedAt: true, accessMethod: true, accessDomain: true, companyEmail: true, companyEmailVerified: true },
  });
  return gateProofEmail(me, domain, now);
}

/** The decision itself, without the database, so it can be tested directly. */
export function gateProofEmail(
  me: { accessVerifiedAt: Date | null; accessMethod: string | null; accessDomain: string | null; companyEmail: string | null; companyEmailVerified: boolean | null } | null,
  domain: string,
  now: Date = new Date(),
): string | null {
  if (!me?.accessVerifiedAt || me.accessMethod !== 'EMAIL' || !me.companyEmail || !me.companyEmailVerified) return null;
  if (!domain || (me.accessDomain ?? '').toLowerCase() !== domain.toLowerCase()) return null;
  const age = now.getTime() - me.accessVerifiedAt.getTime();
  if (age < 0 || age > GATE_PROOF_REUSE_DAYS * 86_400_000) return null;
  return emailMatchesDomain(me.companyEmail, domain) ? me.companyEmail.toLowerCase() : null;
}

export async function grantFounderAccess(founderId: string, domain: string, proof: { method: 'EMAIL'; email: string } | { method: 'DNS' }) {
  const now = new Date();
  await prisma.founderUser.update({
    where: { id: founderId },
    data: {
      accessVerifiedAt: now, accessMethod: proof.method, accessDomain: domain, companyDomain: domain,
      ...(proof.method === 'EMAIL' ? { companyEmail: proof.email, companyEmailVerified: true, companyEmailVerifiedAt: now } : {}),
    },
    select: { id: true },
  });
}
