'use server';

import { prisma } from '@udyaibase/database';
import { LEAD_LIMITS, LEAD_STATUSES, leadReference, type LeadKind, type LeadStatus } from '@udyaibase/utils/leads';
import { requireActionAuth } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent } from '@/lib/audit-log';
import { publicError } from '@/lib/public-error';

/**
 * Leads: requests sent from the public "Partner with us" and "Feature your story" forms. The team reads them here,
 * gives each a status, may take one on, and keeps private notes. Replies go by email, from the team's own mail.
 * Names, emails and phone numbers are personal data: reading the list, changing a lead and exporting are on record.
 */

const ROLES = sectionRoles('/leads');

export type LeadRow = {
  id: string; reference: string; kind: LeadKind; status: LeadStatus; name: string; email: string; phone: string | null; role: string | null;
  company: string; website: string | null; message: string; details: Record<string, string | string[]>;
  staffNote: string | null; assignedToEmail: string | null; resubmissions: number; createdAt: string; updatedAt: string;
};

export async function listLeadsAction(): Promise<{ success: true; rows: LeadRow[]; total: number; me: string | null } | { success: false; error: string }> {
  const { error, session } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    const [list, total] = await Promise.all([
      prisma.lead.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
      prisma.lead.count(),
    ]);
    await logAuditEvent({ action: 'VIEW', resourceType: 'LEAD', after: { listed: list.length } });
    const rows: LeadRow[] = list.map((r) => ({
      id: r.id, reference: leadReference(r.id), kind: r.kind as LeadKind, status: r.status as LeadStatus, name: r.name, email: r.email,
      phone: r.phone, role: r.role, company: r.company, website: r.website, message: r.message,
      details: (r.details && typeof r.details === 'object' && !Array.isArray(r.details) ? r.details : {}) as Record<string, string | string[]>,
      staffNote: r.staffNote, assignedToEmail: r.assignedToEmail, resubmissions: r.resubmissions,
      createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    }));
    return { success: true, rows, total, me: session?.user?.email ?? null };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't load the leads. Try again.") };
  }
}

/** Set where a lead stands, who has it, and the team's private note. */
export async function updateLeadAction(id: string, input: { status: string; staffNote?: string | null; assign?: 'me' | 'nobody' | 'keep' }) {
  const { error, session } = await requireActionAuth(ROLES);
  if (error) return { success: false as const, error };
  if (typeof id !== 'string' || !id) return { success: false as const, error: 'This lead no longer exists.' };
  if (!(LEAD_STATUSES as readonly string[]).includes(input?.status)) return { success: false as const, error: 'Unknown status.' };
  const staffNote = String(input.staffNote ?? '').trim();
  if (staffNote.length > LEAD_LIMITS.note) return { success: false as const, error: `Keep the team note under ${LEAD_LIMITS.note.toLocaleString('en-IN')} characters.` };
  try {
    const before = await prisma.lead.findUnique({ where: { id }, select: { status: true, assignedToEmail: true } });
    if (!before) return { success: false as const, error: 'This lead no longer exists.' };
    const assignedToEmail = input.assign === 'me' ? session?.user?.email ?? null : input.assign === 'nobody' ? null : before.assignedToEmail;
    await prisma.lead.update({ where: { id }, data: { status: input.status, staffNote: staffNote || null, assignedToEmail, updatedAt: new Date() } });
    await logAuditEvent({
      action: 'UPDATE', resourceType: 'LEAD', resourceId: id,
      before: { status: before.status, assigned: !!before.assignedToEmail },
      after: { status: input.status, assigned: !!assignedToEmail, hasNote: !!staffNote },
    });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: publicError(e, "Couldn't save that. Try again.") };
  }
}

/** A download of leads leaves the admin with personal data in it, so it is put on record before the file is made. */
export async function recordLeadExportAction(count: number, filter: string) {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false as const, error };
  await logAuditEvent({ action: 'EXPORT', resourceType: 'LEAD', after: { exported: Math.max(0, Math.min(Number(count) || 0, 500)), filter: String(filter).slice(0, 80) } });
  return { success: true as const };
}
