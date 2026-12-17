'use server';

import { prisma } from '@udyaibase/database';
import { requireActionAuth } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent } from '@/lib/audit-log';
import { publicError } from '@/lib/public-error';

/**
 * Email domains nobody may sign up or verify with, on top of the built-in list of throwaway-mail services.
 * The website reads this table on every sign-up and code request (apps/web/lib/security/email-domains.ts).
 */
const ALLOWED = sectionRoles('/settings');

// Blocking one of these would lock out most real people.
const NEVER_BLOCK = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'yahoo.in', 'yahoo.co.in', 'icloud.com', 'proton.me', 'protonmail.com', 'zoho.com', 'rediffmail.com', 'udyaibase.com']);

function cleanDomain(input: unknown): string | null {
  let d = String(input ?? '').trim().toLowerCase();
  d = d.replace(/^https?:\/\//, '').replace(/^.*@/, '').replace(/^www\./, '').split(/[/?#:]/)[0].replace(/\.$/, '');
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(d) && d.length <= 190 ? d : null;
}

export async function listBlockedDomainsAction() {
  const { error } = await requireActionAuth(ALLOWED);
  if (error) return { success: false as const, error };
  try {
    const rows = await prisma.blockedEmailDomain.findMany({ orderBy: { createdAt: 'desc' }, take: 500 });
    return { success: true as const, domains: rows.map((r) => ({ domain: r.domain, reason: r.reason, createdBy: r.createdBy, createdAt: r.createdAt.toISOString() })) };
  } catch (e) {
    return { success: false as const, error: publicError(e) || 'Couldn’t load the list.' };
  }
}

export async function addBlockedDomainAction(input: string, reason?: string) {
  const { session, error } = await requireActionAuth(ALLOWED);
  if (error) return { success: false as const, error };
  const domain = cleanDomain(input);
  if (!domain) return { success: false as const, error: 'Enter a domain like example.com' };
  if (NEVER_BLOCK.has(domain)) return { success: false as const, error: `${domain} is a major email provider. Blocking it would lock out most people.` };
  const note = String(reason ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200) || null;
  try {
    await prisma.blockedEmailDomain.upsert({
      where: { domain },
      create: { domain, reason: note, createdBy: (session as any)?.user?.email ?? null },
      update: { reason: note },
    });
    await logAuditEvent({ action: 'CREATE', resourceType: 'SETTINGS', resourceId: `blocked-domain:${domain}`, after: { domain, reason: note } });
    return { success: true as const, domain };
  } catch (e) {
    return { success: false as const, error: publicError(e) || 'Couldn’t block that domain.' };
  }
}

export async function removeBlockedDomainAction(input: string) {
  const { error } = await requireActionAuth(ALLOWED);
  if (error) return { success: false as const, error };
  const domain = cleanDomain(input);
  if (!domain) return { success: false as const, error: 'Unknown domain' };
  try {
    await prisma.blockedEmailDomain.deleteMany({ where: { domain } });
    await logAuditEvent({ action: 'DELETE', resourceType: 'SETTINGS', resourceId: `blocked-domain:${domain}`, before: { domain } });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: publicError(e) || 'Couldn’t unblock that domain.' };
  }
}
