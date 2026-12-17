'use server';

import { prisma } from '@udyaibase/database';
import {
  FEEDBACK_NOTE_MAX, FEEDBACK_REPLY_MAX, FEEDBACK_STATUSES, feedbackReference,
  type FeedbackKind, type FeedbackPortal, type FeedbackStatus,
} from '@udyaibase/utils/portal-feedback';
import { requireActionAuth } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent } from '@/lib/audit-log';
import { publicError } from '@/lib/public-error';

/**
 * Feedback and feature requests sent from the founder, hiring and events portals. The team reads them here,
 * gives each a status and may write a short reply, which the sender sees in their portal. Nothing is emailed
 * from this screen.
 */

const ROLES = sectionRoles('/feedback');

export type FeedbackRow = {
  id: string; reference: string; portal: FeedbackPortal; kind: FeedbackKind; message: string; rating: number | null;
  fromPath: string | null; accountName: string; accountEmail: string; canContact: boolean; status: FeedbackStatus;
  staffNote: string | null; reply: string | null; repliedAt: string | null; repliedByEmail: string | null; createdAt: string;
};

export async function listFeedbackAction(): Promise<{ success: true; rows: FeedbackRow[]; total: number } | { success: false; error: string }> {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    const [list, total] = await Promise.all([
      prisma.portalFeedback.findMany({ orderBy: { createdAt: 'desc' }, take: 500 }),
      prisma.portalFeedback.count(),
    ]);
    // Names and emails are personal data, so reading the list is on record.
    await logAuditEvent({ action: 'VIEW', resourceType: 'PORTAL_FEEDBACK', after: { listed: list.length } });
    const rows: FeedbackRow[] = list.map((r) => ({
      id: r.id, reference: feedbackReference(r.id), portal: r.portal as FeedbackPortal, kind: r.kind as FeedbackKind, message: r.message,
      rating: r.rating, fromPath: r.fromPath, accountName: r.accountName, accountEmail: r.accountEmail, canContact: r.canContact,
      status: r.status as FeedbackStatus, staffNote: r.staffNote, reply: r.reply, repliedAt: r.repliedAt?.toISOString() ?? null,
      repliedByEmail: r.repliedByEmail, createdAt: r.createdAt.toISOString(),
    }));
    return { success: true, rows, total };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't load the feedback. Try again.") };
  }
}

/** Set where a piece of feedback stands, the team's private note and the reply the sender sees. */
export async function updateFeedbackAction(id: string, input: { status: string; staffNote?: string | null; reply?: string | null }) {
  const { error, session } = await requireActionAuth(ROLES);
  if (error) return { success: false as const, error };
  if (typeof id !== 'string' || !id) return { success: false as const, error: 'This feedback no longer exists.' };
  if (!(FEEDBACK_STATUSES as readonly string[]).includes(input?.status)) return { success: false as const, error: 'Unknown status.' };
  const staffNote = String(input.staffNote ?? '').trim();
  const reply = String(input.reply ?? '').trim();
  if (staffNote.length > FEEDBACK_NOTE_MAX) return { success: false as const, error: `Keep the team note under ${FEEDBACK_NOTE_MAX.toLocaleString('en-IN')} characters.` };
  if (reply.length > FEEDBACK_REPLY_MAX) return { success: false as const, error: `Keep the reply under ${FEEDBACK_REPLY_MAX.toLocaleString('en-IN')} characters.` };
  try {
    const before = await prisma.portalFeedback.findUnique({ where: { id }, select: { status: true, reply: true, repliedAt: true, repliedByEmail: true } });
    if (!before) return { success: false as const, error: 'This feedback no longer exists.' };
    const replyChanged = (before.reply ?? '') !== reply;
    await prisma.portalFeedback.update({
      where: { id },
      data: {
        status: input.status,
        staffNote: staffNote || null,
        reply: reply || null,
        // The date and name on a reply are of its last change; clearing the reply clears them.
        ...(replyChanged ? { repliedAt: reply ? new Date() : null, repliedByEmail: reply ? session?.user?.email ?? null : null } : {}),
        updatedAt: new Date(),
      },
    });
    await logAuditEvent({
      action: 'UPDATE', resourceType: 'PORTAL_FEEDBACK', resourceId: id,
      before: { status: before.status, hadReply: !!before.reply },
      after: { status: input.status, hasReply: !!reply, replyChanged },
    });
    return { success: true as const };
  } catch (e) {
    return { success: false as const, error: publicError(e, "Couldn't save that. Try again.") };
  }
}
