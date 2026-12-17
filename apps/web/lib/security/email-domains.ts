import { Resolver } from 'node:dns/promises';
import { isDisposableEmailDomain } from 'disposable-email-domains-js';
import { prisma } from '@udyaibase/database';
import { extractEmailDomain, isDisposableEmail as onShortList } from '@udyaibase/utils';

/**
 * Whether an email address may not be used to sign up or to verify anything. Three checks, in order:
 *
 *   1. the domain is on a throwaway-mail list (the maintained public list of several thousand, plus our short one);
 *   2. the domain, or a parent of it, is one staff have blocked (the BlockedEmailDomain table);
 *   3. the domain's mail is handled by a throwaway-mail service: its mail servers (MX records) sit on a listed or
 *      blocked domain. Temp-mail services add new domains every day, faster than any list, but those domains
 *      all point at the same few mail servers.
 *
 * Server only: it carries the full list, reads the database and asks DNS. A database or DNS hiccup never blocks a
 * real person and never lets a listed domain through: the checks that could not run are skipped, the rest apply.
 */
export async function isBlockedEmail(email: string): Promise<boolean> {
  return isBlockedEmailDomain(extractEmailDomain(String(email ?? '')));
}

/** Mail servers of throwaway services whose own name is not on the public list. */
// wabblywabble.com and wallywatts.com carried the mail of kruat.com, the domain used in the 14 Dec 2026 probing.
const THROWAWAY_MAIL_SERVERS = ['wabblywabble.com', 'wallywatts.com', 'mail.tm', 'mailinator.com', 'guerrillamail.com', 'yopmail.com', 'temp-mail.org', '1secmail.com', 'emailfake.com', 'generator.email', 'maildrop.cc', 'mailsac.com', 'moakt.com', 'tempmail.plus'];

const listed = (domain: string) => onShortList(`x@${domain}`) || isDisposableEmailDomain(domain);

/** The domain itself and every parent that still has a dot: mail.bad.example, bad.example. */
function withParents(domain: string): string[] {
  const parts = domain.split('.');
  return parts.slice(0, -1).map((_, i) => parts.slice(i).join('.'));
}

async function staffBlocked(domains: string[]): Promise<boolean> {
  if (domains.length === 0) return false;
  try {
    return !!(await prisma.blockedEmailDomain.findFirst({ where: { domain: { in: domains } }, select: { domain: true } }));
  } catch (err) {
    console.error('[email-domains] blocked-domain lookup failed:', err instanceof Error ? err.message : err);
    return false;
  }
}

// One short DNS question per domain, remembered for ten minutes (sign-up asks about the same domain several times).
const MX_TTL_MS = 10 * 60 * 1000;
const mxCache = new Map<string, { at: number; hosts: string[] | null }>();

/** The domain's mail servers, lower-cased; an empty list when it has none; null when DNS could not be asked. */
export async function mailServersOf(domain: string): Promise<string[] | null> {
  const hit = mxCache.get(domain);
  if (hit && Date.now() - hit.at < MX_TTL_MS) return hit.hosts;
  let hosts: string[] | null;
  try {
    const resolver = new Resolver({ timeout: 1500, tries: 1 });
    const records = await resolver.resolveMx(domain);
    hosts = records.map((r) => String(r.exchange ?? '').toLowerCase().replace(/\.$/, '')).filter((h) => h.includes('.'));
  } catch (err) {
    const code = (err as { code?: string })?.code;
    // No such domain, or no mail records: a real answer. Anything else (timeout, server failure) is "don't know".
    hosts = code === 'ENOTFOUND' || code === 'ENODATA' ? [] : null;
  }
  if (mxCache.size > 2000) mxCache.clear();
  mxCache.set(domain, { at: Date.now(), hosts });
  return hosts;
}

export async function isBlockedEmailDomain(rawDomain: string): Promise<boolean> {
  const domain = String(rawDomain ?? '').trim().toLowerCase().replace(/\.$/, '');
  if (!domain || !domain.includes('.') || !/^[a-z0-9.-]+$/.test(domain)) return false;
  if (listed(domain)) return true;
  if (await staffBlocked(withParents(domain))) return true;

  // Where does this domain's mail actually go?
  const servers = await mailServersOf(domain);
  if (!servers || servers.length === 0) return false;
  const serverDomains = [...new Set(servers.flatMap(withParents))];
  if (serverDomains.some((d) => listed(d) || THROWAWAY_MAIL_SERVERS.includes(d))) return true;
  return staffBlocked(serverDomains);
}
