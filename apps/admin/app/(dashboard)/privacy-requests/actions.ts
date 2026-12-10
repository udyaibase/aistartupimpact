'use server';

import { prisma } from '@udyaibase/database';
import { PRIVACY_STATUSES, daysLeft, type PrivacyKind, type PrivacyPortal, type PrivacyStatus } from '@udyaibase/utils/privacy-requests';
import { requireActionAuth } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent } from '@/lib/audit-log';
import { publicError } from '@/lib/public-error';

/**
 * Privacy requests (DPDP): what people asked us to do with their data, and the date each must be answered by.
 * The work itself (sending a copy, correcting, deleting) is done by staff after confirming who is asking; this
 * screen is the record that it was received, when it is due and how it ended.
 */

const ROLES = sectionRoles('/privacy-requests');

export type PrivacyRequestRow = {
  id: string; reference: string; kind: PrivacyKind; name: string; email: string; portal: PrivacyPortal | null; details: string | null;
  nomineeName: string | null; nomineeEmail: string | null; nomineeRelation: string | null;
  status: PrivacyStatus; createdAt: string; dueAt: string; daysLeft: number;
  resolvedAt: string | null; resolvedByEmail: string | null; resolutionNote: string | null;
};

export async function listPrivacyRequestsAction(): Promise<{ success: true; rows: PrivacyRequestRow[] } | { success: false; error: string }> {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    const list = await prisma.privacyRequest.findMany({ orderBy: [{ status: 'asc' }, { dueAt: 'asc' }], take: 500 });
    // Reading people's requests is itself access to personal data, so it is on record.
    await logAuditEvent({ action: 'VIEW', resourceType: 'PRIVACY_REQUEST', after: { listed: list.length } });
    const rows = list.map((r) => ({
      id: r.id, reference: `PR-${r.id.slice(0, 8).toUpperCase()}`, kind: r.kind as PrivacyKind, name: r.name, email: r.email,
      portal: (r.portal as PrivacyPortal | null) ?? null, details: r.details, nomineeName: r.nomineeName, nomineeEmail: r.nomineeEmail,
      nomineeRelation: r.nomineeRelation, status: r.status as PrivacyStatus, createdAt: r.createdAt.toISOString(), dueAt: r.dueAt.toISOString(),
      daysLeft: daysLeft(r.dueAt), resolvedAt: r.resolvedAt?.toISOString() ?? null, resolvedByEmail: r.resolvedByEmail, resolutionNote: r.resolutionNote,
    }));
    const order: Record<string, number> = { OPEN: 0, IN_PROGRESS: 1, RESOLVED: 2 };
    rows.sort((a, b) => order[a.status] - order[b.status] || a.dueAt.localeCompare(b.dueAt));
    return { success: true, rows };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't load the privacy requests. Try again.") };
  }
}

/** Move a request on. Closing it needs a note saying what was done, which is the record if the Board ever asks. */
export async function updatePrivacyRequestAction(id: string, status: string, note?: string | null) {
  const { error, session } = await requireActionAuth(ROLES);
  if (error) return { success: false as const, error };
  if (!(PRIVACY_STATUSES as readonly string[]).includes(status)) return { success: false as const, error: 'Unknown status.' };
  const text = (note ?? '').trim().slice(0, 2000);
  if (status === 'RESOLVED' && text.length < 10) return { success: false as const, error: 'Say what was done, in a sentence or two.' };
  try {
    const before = await prisma.privacyRequest.findUnique({ where: { id }, select: { status: true, kind: true } });
    if (!before) return { success: false as const, error: 'This request no longer exists.' };
    await prisma.privacyRequest.update({
      where: { id },
      data: status === 'RESOLVED'
        ? { status, resolutionNote: text, resolvedAt: new Date(), resolvedByEmail: session?.user?.email ?? null, updatedAt: new Date() }
        : { status, resolvedAt: null, resolvedByEmail: null, ...(text ? { resolutionNote: text } : {}), updatedAt: new Date() },
    });
    await logAuditEvent({ action: 'UPDATE', resourceType: 'PRIVACY_REQUEST', resourceId: id, before: { status: before.status }, after: { status, kind: before.kind } });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: publicError(e, "Couldn't save that. Try again.") };
  }
}
