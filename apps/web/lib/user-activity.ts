import { createHmac } from 'crypto';
import type { NextRequest } from 'next/server';
import { headers } from 'next/headers';
import { prisma } from '@udyaibase/database';
import { emailFingerprint, type WebUserActivity } from '@udyaibase/utils/audit-trail';
import { clientIpFromHeaders } from '@/lib/client-ip';

/**
 * Activity log of a website user's account: what was done, when and from where. Staff read it in the admin's
 * Audit log. It has no link to the account row, so the record that an account was deleted outlives the account.
 *
 * The email is stored only as a keyed fingerprint, never as the address: the admin computes the same fingerprint
 * from an email a person gives us and finds their records with it. Both apps must share the key, so it comes from
 * AUDIT_HASH_SECRET or, failing that, the secret the two apps already share.
 *
 * Never pass passwords, codes or tokens in metadata. A logging failure must never break the action itself.
 */
export function auditEmailHash(email: string | null | undefined): string | null {
  const key = process.env.AUDIT_HASH_SECRET || process.env.INTERNAL_API_SECRET;
  if (!email || !key) return null;
  return emailFingerprint(email, (text) => createHmac('sha256', key).update(text).digest('hex'));
}

async function currentHeaders(): Promise<Headers | null> {
  try { return await headers(); } catch { return null; }
}

export async function logWebUserActivity(
  who: { id?: string | null; email?: string | null },
  action: WebUserActivity,
  opts: { request?: NextRequest | Request; metadata?: Record<string, string | number | boolean> } = {},
): Promise<void> {
  try {
    const requestHeaders = opts.request?.headers ?? (await currentHeaders());
    await prisma.webUserActivityLog.create({
      data: {
        webUserId: who.id ?? null,
        emailHash: auditEmailHash(who.email),
        action,
        ipAddress: requestHeaders ? clientIpFromHeaders(requestHeaders) : null,
        userAgent: requestHeaders?.get('user-agent')?.slice(0, 300) ?? null,
        metadata: opts.metadata,
      },
    });
  } catch (err) {
    console.error('[user-activity] could not record', action, err instanceof Error ? err.message : 'unknown error');
  }
}
