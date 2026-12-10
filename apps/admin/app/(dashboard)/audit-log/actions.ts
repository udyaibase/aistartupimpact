'use server';

import { createHash } from 'crypto';
import { prisma } from '@udyaibase/database';
import { AUDIT_SOURCE_LABEL, describeAuditFilter, exportRecordText, sanitizeAuditFilter, type IntegrityResult } from '@udyaibase/utils/audit-trail';
import { requireActionAuth } from '@/lib/api-auth';
import { sectionRoles } from '@/lib/section-access';
import { logAuditEvent } from '@/lib/audit-log';
import { toCsv } from '@/lib/csv';
import { publicError } from '@/lib/public-error';
import { checkAuditIntegrity, readAuditTrail, readAuditTrailForExport, type AuditTrailRow } from '@/lib/audit-trail';

/**
 * Audit log: every record of who did what, across the website, the portals and the admin, in one place, with an
 * export that can be handed to a court or regulator. Reading it is access to personal data, so reads and exports
 * are themselves recorded.
 */

const ROLES = sectionRoles('/audit-log');
const PAGE_SIZE = 50;
const EXPORT_LIMIT = 20_000;

type Fail = { success: false; error: string };

export async function loadAuditTrailAction(rawFilter: unknown, pageRaw: number): Promise<{ success: true; rows: AuditTrailRow[]; total: number; page: number; pageSize: number } | Fail> {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    const filter = sanitizeAuditFilter(rawFilter);
    const page = Math.min(2000, Math.max(1, Math.floor(Number(pageRaw)) || 1));
    const { rows, total } = await readAuditTrail(filter, page, PAGE_SIZE);
    // One entry per search, not per page turned.
    if (page === 1) await logAuditEvent({ action: 'VIEW', resourceType: 'AUDIT_TRAIL', after: { covers: describeAuditFilter(filter), matched: total } });
    return { success: true, rows, total, page, pageSize: PAGE_SIZE };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't load the audit log. Try again.") };
  }
}

export async function checkIntegrityAction(): Promise<{ success: true; result: IntegrityResult } | Fail> {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    return { success: true, result: await checkAuditIntegrity() };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't run the integrity check. Try again.") };
  }
}

export interface AuditExport { csv: string; fileName: string; record: string; recordName: string; sha256: string; rows: number; capped: boolean }

/** The matching entries as a CSV, with a record of who produced it, when, and the file's SHA-256. */
export async function exportAuditTrailAction(rawFilter: unknown): Promise<{ success: true; file: AuditExport } | Fail> {
  const { session, error } = await requireActionAuth(ROLES);
  if (error || !session) return { success: false, error: error || 'Unauthorized' };
  try {
    const filter = sanitizeAuditFilter(rawFilter);
    const [rows, integrity] = await Promise.all([readAuditTrailForExport(filter, EXPORT_LIMIT + 1), checkAuditIntegrity()]);
    const capped = rows.length > EXPORT_LIMIT;
    const list = capped ? rows.slice(0, EXPORT_LIMIT) : rows;
    const csv = toCsv(
      ['Time (UTC)', 'Log', 'Who', 'Action', 'On', 'Details', 'IP address', 'Reference'],
      list.map((r) => [r.at, AUDIT_SOURCE_LABEL[r.source], r.actor, r.action, r.target, r.detail, r.ip, r.ref]),
    );
    const sha256 = createHash('sha256').update(csv, 'utf8').digest('hex');
    const producedAt = new Date();
    const stamp = producedAt.toISOString().replace(/[-:]/g, '').slice(0, 15);
    const fileName = `udyaibase-audit-log-${stamp}Z.csv`;
    const record = exportRecordText({ producedBy: session.user.email, producedAt, filter, rows: list.length, capped, fileName, sha256, integrity });
    // The export is on the staff log with the file's fingerprint, so the file can later be matched to this moment.
    await logAuditEvent({ action: 'EXPORT', resourceType: 'AUDIT_TRAIL', after: { file: fileName, sha256, rows: list.length, covers: describeAuditFilter(filter) } });
    return { success: true, file: { csv, fileName, record, recordName: fileName.replace(/\.csv$/, '-record.txt'), sha256, rows: list.length, capped } };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't make the export. Try narrower dates.") };
  }
}

export interface LegalHoldRow { id: string; caseRef: string; reason: string; createdByEmail: string; createdAt: string; releasedAt: string | null; releasedByEmail: string | null; releaseNote: string | null }

export async function listLegalHoldsAction(): Promise<{ success: true; holds: LegalHoldRow[] } | Fail> {
  const { error } = await requireActionAuth(ROLES);
  if (error) return { success: false, error };
  try {
    const list = await prisma.legalHold.findMany({ orderBy: [{ releasedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], take: 100 });
    return { success: true, holds: list.map((h) => ({ ...h, createdAt: h.createdAt.toISOString(), releasedAt: h.releasedAt?.toISOString() ?? null })) };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't load the legal holds.") };
  }
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Starts a hold: from now, the daily job deletes no logs until every hold is released. */
export async function addLegalHoldAction(input: { caseRef?: unknown; reason?: unknown }): Promise<{ success: true } | (Fail & { field?: 'caseRef' | 'reason' })> {
  const { session, error } = await requireActionAuth(ROLES);
  if (error || !session) return { success: false, error: error || 'Unauthorized' };
  const caseRef = clean(input?.caseRef, 120);
  const reason = clean(input?.reason, 1000);
  if (caseRef.length < 3) return { success: false, error: 'Give the case a name or number.', field: 'caseRef' };
  if (reason.length < 10) return { success: false, error: 'Say why the records must be kept, in a sentence.', field: 'reason' };
  try {
    const hold = await prisma.legalHold.create({ data: { caseRef, reason, createdByEmail: session.user.email } });
    await logAuditEvent({ action: 'CREATE', resourceType: 'LEGAL_HOLD', resourceId: hold.id, after: { caseRef, reason } });
    return { success: true };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't start the hold. Try again.") };
  }
}

export async function releaseLegalHoldAction(id: string, noteRaw: unknown): Promise<{ success: true } | Fail> {
  const { session, error } = await requireActionAuth(ROLES);
  if (error || !session) return { success: false, error: error || 'Unauthorized' };
  const note = clean(noteRaw, 1000);
  if (note.length < 10) return { success: false, error: 'Say why the hold can end, in a sentence.' };
  try {
    const done = await prisma.legalHold.updateMany({ where: { id: String(id), releasedAt: null }, data: { releasedAt: new Date(), releasedByEmail: session.user.email, releaseNote: note } });
    if (!done.count) return { success: false, error: 'That hold has already been released.' };
    await logAuditEvent({ action: 'UPDATE', resourceType: 'LEGAL_HOLD', resourceId: String(id), after: { released: true, note } });
    return { success: true };
  } catch (e) {
    return { success: false, error: publicError(e, "Couldn't release the hold. Try again.") };
  }
}
