import { createHmac } from 'crypto';
import { Prisma, prisma, checkAuditIntegrity as checkIntegrity } from '@udyaibase/database';
import { emailFingerprint, type AuditSource, type AuditTrailFilter, type IntegrityResult } from '@udyaibase/utils/audit-trail';

/**
 * One reading of every log in the product, in one shape: when, who, what, on what, and from where. Each log keeps
 * its own table and its own rules; this only reads them. Nothing here changes a log.
 */

export interface AuditTrailRow {
  id: string; at: string; source: AuditSource; actor: string; action: string; target: string; detail: string; ip: string; ref: string;
}

const DETAIL = 600;

/** Rupees from paise, as text. */
const rupees = (col: Prisma.Sql) => Prisma.sql`'Rs ' || to_char(coalesce(${col}, 0) / 100.0, 'FM999999990.00')`;

/**
 * One or more SELECTs per log, all returning the same nine columns:
 * id, at, source, actor, action, target, detail, ip, ref.
 */
const SOURCE_SQL: Record<AuditSource, Prisma.Sql[]> = {
  STAFF: [Prisma.sql`
    SELECT al.id::text AS id, al."createdAt" AS at, 'STAFF' AS source, coalesce(u.email, al.after->>'email', 'not a staff account') AS actor, al.action AS action,
      al."resourceType" || coalesce(' ' || al."resourceId", '') AS target,
      left(coalesce(al.after::text, al.before::text, ''), ${DETAIL}) AS detail, coalesce(al."ipAddress", '') AS ip,
      coalesce('no. ' || al.seq::text, '') AS ref
    FROM "AuditLog" al LEFT JOIN "User" u ON u.id = al."userId"`],
  SITE_USER: [Prisma.sql`
    SELECT l.id::text, l."createdAt", 'SITE_USER', coalesce(w.email, 'deleted account'), l.action, 'Website account ' || coalesce(l."webUserId", ''),
      left(concat_ws('; ', nullif(l.metadata::text, ''), nullif(l."userAgent", '')), ${DETAIL}), coalesce(l."ipAddress", ''), coalesce(l."emailHash", '')
    FROM "WebUserActivityLog" l LEFT JOIN "WebUser" w ON w.id = l."webUserId"`],
  FOUNDER: [Prisma.sql`
    SELECT f.id::text, f."createdAt", 'FOUNDER', coalesce(fu.email, 'deleted founder ' || f."founderId"), f.action, 'Founder account',
      left(coalesce(f.metadata::text, ''), ${DETAIL}), coalesce(f."ipAddress", ''), ''
    FROM "FounderActivityLog" f LEFT JOIN "FounderUser" fu ON fu.id = f."founderId"`],
  PORTAL: [Prisma.sql`
    SELECT w.id::text, w."createdAt", 'PORTAL', coalesce(w."actorEmail", w."actorName", 'System'), w.action,
      CASE w.workspace WHEN 'EMPLOYER' THEN 'Hiring workspace ' ELSE 'Event workspace ' END || w."workspaceId",
      left(coalesce(w.metadata::text, ''), ${DETAIL}), coalesce(w."ipAddress", ''), ''
    FROM "WorkspaceActivityLog" w`],
  SIGN_IN: [
    Prisma.sql`
    SELECT ws.id::text, ws."createdAt", 'SIGN_IN', w.email, 'SIGN_IN', 'Website account', left(coalesce(ws."userAgent", ''), ${DETAIL}), coalesce(ws."ipAddress", ''), ''
    FROM "WebUserSession" ws JOIN "WebUser" w ON w.id = ws."webUserId"`,
    Prisma.sql`
    SELECT fs.id::text, fs."createdAt", 'SIGN_IN', fu.email, 'SIGN_IN', 'Founder account', left(coalesce(fs."userAgent", ''), ${DETAIL}), coalesce(fs."ipAddress", ''), ''
    FROM "FounderSession" fs JOIN "FounderUser" fu ON fu.id = fs."userId"`,
    Prisma.sql`
    SELECT os.id::text, os."createdAt", 'SIGN_IN', o.email, 'SIGN_IN', 'Event host account', left(coalesce(os."userAgent", ''), ${DETAIL}), coalesce(os."ipAddress", ''), ''
    FROM "EventOrganizerSession" os JOIN "EventOrganizer" o ON o.id = os."organizerId"`,
    Prisma.sql`
    SELECT us.id::text, us."createdAt", 'SIGN_IN', uu.email, 'SIGN_IN', 'Combined account (' || us.source || ')', left(coalesce(us."userAgent", ''), ${DETAIL}), coalesce(us."ipAddress", ''), ''
    FROM "UnifiedSession" us JOIN "UnifiedUser" uu ON uu.id = us."userId"`,
  ],
  TERMS: [
    Prisma.sql`
    SELECT 'web-' || w.id, w."termsAcceptedAt", 'TERMS', w.email, 'TERMS_ACCEPTED', 'Website account',
      concat_ws('; ', 'version ' || coalesce(w."termsVersion", 'not recorded'), '18 or older confirmed ' || coalesce(to_char(w."ageConfirmedAt", 'YYYY-MM-DD'), 'not recorded')), '', ''
    FROM "WebUser" w WHERE w."termsAcceptedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'host-' || o.id, o."termsAcceptedAt", 'TERMS', o.email, 'TERMS_ACCEPTED', 'Event host account',
      concat_ws('; ', 'version ' || coalesce(o."termsVersion", 'not recorded'), '18 or older confirmed ' || coalesce(to_char(o."ageConfirmedAt", 'YYYY-MM-DD'), 'not recorded')), '', ''
    FROM "EventOrganizer" o WHERE o."termsAcceptedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'emp-' || e.id, e."termsAcceptedAt", 'TERMS', e.email, 'TERMS_ACCEPTED', 'Hiring account ' || e."companyName",
      concat_ws('; ', 'version ' || coalesce(e."termsVersion", 'not recorded'), '18 or older confirmed ' || coalesce(to_char(e."ageConfirmedAt", 'YYYY-MM-DD'), 'not recorded')), '', ''
    FROM "JobBoardEmployer" e WHERE e."termsAcceptedAt" IS NOT NULL`,
  ],
  CONSENT: [Prisma.sql`
    SELECT c.id::text, coalesce(c.created_at, c."timestamp"), 'CONSENT', 'Visitor ' || c.consent_id, 'COOKIE_CHOICE ' || c.method, 'Cookie policy ' || c.policy_version,
      left(concat_ws('; ', c.categories::text, nullif(c.country, '')), ${DETAIL}), '', ''
    FROM consent_logs c`],
  NEWSLETTER: [
    Prisma.sql`
    SELECT 'sub-' || n.id, coalesce(n."consentAt", n."subscribedAt"), 'NEWSLETTER', n.email, 'NEWSLETTER_SIGNUP', 'Newsletter',
      left(concat_ws('; ', 'from ' || coalesce(n."consentSource", n.source, 'not recorded'), nullif(n."consentText", '')), ${DETAIL}), '', ''
    FROM "NewsletterSubscriber" n`,
    Prisma.sql`
    SELECT 'unsub-' || x.id, x."unsubscribedAt", 'NEWSLETTER', x.email, 'UNSUBSCRIBED', 'Newsletter',
      left(concat_ws('; ', nullif(x.reason, ''), nullif(x.feedback, '')), ${DETAIL}), coalesce(x."ipAddress", ''), ''
    FROM "NewsletterUnsubscribe" x`,
  ],
  PRIVACY: [
    Prisma.sql`
    SELECT 'in-' || r.id, r."createdAt", 'PRIVACY', r.email, 'REQUEST ' || r.kind, 'Privacy request PR-' || upper(left(r.id, 8)),
      left(concat_ws('; ', nullif(r.details, ''), 'nominee ' || r."nomineeName"), ${DETAIL}), '', ''
    FROM "PrivacyRequest" r`,
    Prisma.sql`
    SELECT 'out-' || r.id, r."resolvedAt", 'PRIVACY', coalesce(r."resolvedByEmail", 'staff'), 'REQUEST RESOLVED', 'Privacy request PR-' || upper(left(r.id, 8)) || ' from ' || r.email,
      left(coalesce(r."resolutionNote", ''), ${DETAIL}), '', ''
    FROM "PrivacyRequest" r WHERE r."resolvedAt" IS NOT NULL`,
  ],
  PAYMENT: [
    Prisma.sql`
    SELECT 'adv-' || p.id, coalesce(p."paidAt", p."failedAt", p."createdAt"), 'PAYMENT', coalesce(fu.email, p."founderId"), 'PAYMENT ' || p.status::text, 'Advertising ' || p.purpose::text,
      concat_ws('; ', ${rupees(Prisma.sql`p."totalPaise"`)}, 'order ' || p."razorpayOrderId", 'payment ' || p."razorpayPaymentId"), '', p.id
    FROM "AdvPayment" p LEFT JOIN "FounderUser" fu ON fu.id = p."founderId"`,
    Prisma.sql`
    SELECT 'advr-' || p.id, p."refundedAt", 'PAYMENT', coalesce(fu.email, p."founderId"), 'REFUNDED', 'Advertising ' || p.purpose::text,
      concat_ws('; ', ${rupees(Prisma.sql`p."refundAmountPaise"`)}, 'payment ' || p."razorpayPaymentId"), '', p.id
    FROM "AdvPayment" p LEFT JOIN "FounderUser" fu ON fu.id = p."founderId" WHERE p."refundedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'job-' || p.id, coalesce(p."paidAt", p."failedAt", p."createdAt"), 'PAYMENT', coalesce(p."paidByEmail", e.email), 'PAYMENT ' || p.status::text, 'Hiring plan ' || p.plan::text || ' for ' || e."companyName",
      concat_ws('; ', ${rupees(Prisma.sql`p."totalPaise"`)}, 'invoice ' || p."invoiceNumber", 'order ' || p."razorpayOrderId", 'payment ' || p."razorpayPaymentId"), '', p.id
    FROM "JobBoardPayment" p JOIN "JobBoardEmployer" e ON e.id = p."employerId"`,
    Prisma.sql`
    SELECT 'jobr-' || p.id, p."refundedAt", 'PAYMENT', coalesce(p."refundedByEmail", 'staff'), 'REFUNDED', 'Hiring plan ' || p.plan::text || ' for ' || e."companyName",
      concat_ws('; ', ${rupees(Prisma.sql`p."refundAmountPaise"`)}, nullif(p."refundReason", ''), 'credit note ' || p."creditNoteNumber", 'refund ' || p."refundId"), '', p.id
    FROM "JobBoardPayment" p JOIN "JobBoardEmployer" e ON e.id = p."employerId" WHERE p."refundedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'host-' || p.id, coalesce(p."paidAt", p."failedAt", p."createdAt"), 'PAYMENT', coalesce(p."paidByEmail", o.email), 'PAYMENT ' || p.status::text, 'Event plan ' || p.kind,
      concat_ws('; ', ${rupees(Prisma.sql`p."totalPaise"`)}, 'invoice ' || p."invoiceNumber", 'order ' || p."razorpayOrderId", 'payment ' || p."razorpayPaymentId"), '', p.id
    FROM "OrganizerPayment" p JOIN "EventOrganizer" o ON o.id = p."organizerId"`,
    Prisma.sql`
    SELECT 'hostr-' || p.id, p."refundedAt", 'PAYMENT', coalesce(p."refundedByEmail", 'staff'), 'REFUNDED', 'Event plan ' || p.kind,
      concat_ws('; ', ${rupees(Prisma.sql`p."refundAmountPaise"`)}, nullif(p."refundReason", ''), 'credit note ' || p."creditNoteNumber", 'refund ' || p."refundId"), '', p.id
    FROM "OrganizerPayment" p WHERE p."refundedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'tkt-' || r.id, r."paidAt", 'PAYMENT', coalesce(r."guestEmail", 'attendee (details removed)'), 'TICKET PAID', 'Event ' || coalesce(ev.title, r."eventId"),
      concat_ws('; ', ${rupees(Prisma.sql`r."amountPaise"`)}, 'order ' || r."razorpayOrderId", 'payment ' || r."razorpayPaymentId"), '', r.id
    FROM "EventRegistration" r LEFT JOIN "Event" ev ON ev.id = r."eventId" WHERE r."paidAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'tktr-' || r.id, r."refundedAt", 'PAYMENT', coalesce(r."guestEmail", 'attendee (details removed)'), 'TICKET REFUNDED', 'Event ' || coalesce(ev.title, r."eventId"),
      concat_ws('; ', ${rupees(Prisma.sql`r."amountPaise"`)}, 'refund ' || r."refundId"), '', r.id
    FROM "EventRegistration" r LEFT JOIN "Event" ev ON ev.id = r."eventId" WHERE r."refundedAt" IS NOT NULL`,
  ],
  OWNERSHIP: [Prisma.sql`
    SELECT v.id::text, v."createdAt", 'OWNERSHIP', coalesce(fu.email, v."userId"),
      v.action || ' by ' || v.method || CASE WHEN v.success THEN ' (succeeded)' ELSE ' (failed)' END,
      'Startup ' || coalesce(s.name, v."startupId"),
      left(concat_ws('; ', nullif(v.email, ''), nullif(v."dnsRecord", ''), nullif(v."errorMessage", '')), ${DETAIL}), coalesce(v."ipAddress", ''), ''
    FROM "StartupVerificationLog" v LEFT JOIN "FounderUser" fu ON fu.id = v."userId" LEFT JOIN "Startup" s ON s.id = v."startupId"`],
  TRANSFER: [
    Prisma.sql`
    SELECT 'st-' || t.id, t."createdAt", 'TRANSFER', coalesce(fu.email, t."fromUserId"), 'STARTUP TRANSFER ' || t.status, 'Startup ' || coalesce(s.name, t."startupId"),
      concat_ws('; ', 'to ' || t."toEmail", 'answered ' || to_char(t."respondedAt", 'YYYY-MM-DD')), '', ''
    FROM "StartupOwnershipTransfer" t LEFT JOIN "FounderUser" fu ON fu.id = t."fromUserId" LEFT JOIN "Startup" s ON s.id = t."startupId"`,
    Prisma.sql`
    SELECT 'ot-' || t.id, t."createdAt", 'TRANSFER', coalesce(o.email, t."organizerId"), 'EVENT WORKSPACE TRANSFER ' || t.status, 'Event workspace ' || coalesce(o.name, t."organizerId"),
      concat_ws('; ', 'to ' || t."toEmail", 'decided ' || to_char(t."decidedAt", 'YYYY-MM-DD')), '', ''
    FROM "OrganizerOwnershipTransfer" t LEFT JOIN "EventOrganizer" o ON o.id = t."organizerId"`,
    Prisma.sql`
    SELECT 'wl-' || l.id, l."createdAt", 'TRANSFER', coalesce(uu.email, l."userId"), 'ACCOUNT ' || upper(l.action), l.workspace || ' ' || l."linkedId",
      concat_ws('; ', CASE WHEN l."emailMatch" THEN 'same email' ELSE 'different email' END, CASE WHEN l.verified THEN 'verified' ELSE 'not verified' END), coalesce(l."ipAddress", ''), ''
    FROM "WorkspaceLinkLog" l LEFT JOIN "UnifiedUser" uu ON uu.id = l."userId"`,
  ],
  VERSION: [
    Prisma.sql`
    SELECT 'lv-' || v.id, v."createdAt", 'VERSION', v."actorLabel" || ' (' || v."actorType" || ')', 'LISTING CHANGED', v."entityType" || ' ' || v."entityId",
      left(concat_ws('; ', nullif(v.note, ''), v.fields::text), ${DETAIL}), '', ''
    FROM "ListingVersion" v`,
    Prisma.sql`
    SELECT 'av-' || v.id, v."createdAt", 'VERSION', coalesce(u.email, v."createdBy", 'not recorded'), 'ARTICLE VERSION ' || v."versionNumber"::text, 'Article ' || v.title,
      left(coalesce(v."changeNote", ''), ${DETAIL}), '', ''
    FROM "ArticleVersion" v LEFT JOIN "User" u ON u.id = v."createdBy"`,
  ],
  APPLICATION: [Prisma.sql`
    SELECT e.id::text, e."createdAt", 'APPLICATION', e."actorEmail", coalesce(e."fromStatus"::text, 'NEW') || ' to ' || e."toStatus"::text,
      'Application ' || e."applicationId",
      left(concat_ws('; ', nullif(e."reasonCode", ''), nullif(e."emailSubject", ''), 'email ' || e."emailStatus"::text), ${DETAIL}), '', ''
    FROM "JobBoardApplicationEvent" e`],
  EVENT_TEAM: [Prisma.sql`
    SELECT t.id::text, t."createdAt", 'EVENT_TEAM', coalesce(o.email, t."teamMemberId", t."organizerId", 'System'), t.action,
      coalesce(nullif(t."targetEmail", ''), nullif(t."targetName", ''), 'Event ' || t."eventId", ''),
      left(coalesce(t.metadata, ''), ${DETAIL}), '', ''
    FROM "TeamActivityLog" t LEFT JOIN "EventOrganizer" o ON o.id = t."organizerId"`],
  CONTENT: [Prisma.sql`
    SELECT c.id::text, c."createdAt", 'CONTENT', coalesce(fu.email, c."actorId") || ' (' || c."actorType" || ')', c.action::text,
      'Startup ' || coalesce(s.name, c."startupId"), left(coalesce(c.metadata::text, ''), ${DETAIL}), '', ''
    FROM "ContentActivityLog" c LEFT JOIN "FounderUser" fu ON fu.id = c."actorId" LEFT JOIN "Startup" s ON s.id = c."startupId"`],
  REPORT: [
    Prisma.sql`
    SELECT 'cr-' || r.id, r."createdAt", 'REPORT', coalesce(r."reporterEmail", 'anonymous visitor'), 'REPORTED ' || r."reportType", r."entityType" || ' ' || r."entityName",
      left(r.description, ${DETAIL}), '', ''
    FROM "ContentReport" r`,
    Prisma.sql`
    SELECT 'crd-' || r.id, r."resolvedAt", 'REPORT', coalesce(r."resolvedBy", 'staff'), 'REPORT ' || r.status::text, r."entityType" || ' ' || r."entityName",
      left(coalesce(r."adminNotes", ''), ${DETAIL}), '', ''
    FROM "ContentReport" r WHERE r."resolvedAt" IS NOT NULL`,
    Prisma.sql`
    SELECT 'fr-' || r.id, r."createdAt", 'REPORT', r."reporterType" || coalesce(' ' || r."reporterId", ''), 'REPORTED ' || r.reason::text,
      coalesce('Founder article ' || r."contentId", 'Milestone ' || r."milestoneId", 'Founder content'), left(coalesce(r.description, ''), ${DETAIL}), '', ''
    FROM "FounderContentReport" r`,
    Prisma.sql`
    SELECT 'frd-' || r.id, r."reviewedAt", 'REPORT', coalesce(r."reviewedBy", 'staff'), 'REPORT ' || r.status::text,
      coalesce('Founder article ' || r."contentId", 'Milestone ' || r."milestoneId", 'Founder content'), '', '', ''
    FROM "FounderContentReport" r WHERE r."reviewedAt" IS NOT NULL`,
  ],
  EMAIL: [Prisma.sql`
    SELECT m.id::text, m."sentAt", 'EMAIL', 'System', 'EMAIL ' || upper(m.status), m."to",
      left(m.type || ': ' || m.subject || coalesce(' (' || m.error || ')', ''), ${DETAIL}), '', coalesce(m."resendId", '')
    FROM "EmailLog" m`],
};

/**
 * The fingerprint a website user's email is stored as (apps/web/lib/user-activity.ts uses the same key), so a
 * search by email also finds the records of an account that no longer exists.
 */
export function auditEmailHash(email: string): string | null {
  const key = process.env.AUDIT_HASH_SECRET || process.env.INTERNAL_API_SECRET;
  if (!key) return null;
  return emailFingerprint(email, (text) => createHmac('sha256', key).update(text).digest('hex'));
}

function whereOf(f: AuditTrailFilter): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`t.at IS NOT NULL`];
  if (f.from) parts.push(Prisma.sql`t.at >= ${new Date(`${f.from}T00:00:00.000Z`)}`);
  if (f.to) parts.push(Prisma.sql`t.at < ${new Date(new Date(`${f.to}T00:00:00.000Z`).getTime() + 864e5)}`);
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    // An email also matches by fingerprint: that is how a deleted account's records are found.
    const print = auditEmailHash(f.q);
    parts.push(print
      ? Prisma.sql`(t.actor ILIKE ${like} OR t.action ILIKE ${like} OR t.target ILIKE ${like} OR t.detail ILIKE ${like} OR t.ip ILIKE ${like} OR t.ref = ${print})`
      : Prisma.sql`(t.actor ILIKE ${like} OR t.action ILIKE ${like} OR t.target ILIKE ${like} OR t.detail ILIKE ${like} OR t.ip ILIKE ${like})`);
  }
  return Prisma.join(parts, ' AND ');
}

/** The chosen logs as one table `t`. The column names are given here, so no single SELECT has to carry them. */
const unionOf = (f: AuditTrailFilter) => Prisma.sql`(${Prisma.join(f.sources.flatMap((s) => SOURCE_SQL[s]), ' UNION ALL ')}) AS t(id, at, source, actor, action, target, detail, ip, ref)`;

type Raw = { id: string; at: Date; source: AuditSource; actor: string | null; action: string | null; target: string | null; detail: string | null; ip: string | null; ref: string | null };
const tidy = (r: Raw): AuditTrailRow => ({
  id: `${r.source}:${r.id}`, at: r.at.toISOString(), source: r.source, actor: r.actor ?? '', action: r.action ?? '', target: r.target ?? '',
  detail: r.detail ?? '', ip: r.ip ?? '', ref: r.ref ?? '',
});

/** A page of the combined log, newest first, and how many entries match in all. */
export async function readAuditTrail(f: AuditTrailFilter, page: number, pageSize: number): Promise<{ rows: AuditTrailRow[]; total: number }> {
  const where = whereOf(f);
  const union = unionOf(f);
  const [rows, count] = await Promise.all([
    prisma.$queryRaw<Raw[]>(Prisma.sql`SELECT * FROM ${union} WHERE ${where} ORDER BY t.at DESC, t.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`SELECT count(*) AS n FROM ${union} WHERE ${where}`),
  ]);
  return { rows: rows.map(tidy), total: Number(count[0]?.n ?? 0) };
}

/** Everything that matches, oldest first, for an export. Stops at the limit so one request can't read the whole database. */
export async function readAuditTrailForExport(f: AuditTrailFilter, limit: number): Promise<AuditTrailRow[]> {
  const rows = await prisma.$queryRaw<Raw[]>(Prisma.sql`SELECT * FROM ${unionOf(f)} WHERE ${whereOf(f)} ORDER BY t.at ASC, t.id ASC LIMIT ${limit}`);
  return rows.map(tidy);
}

/** The staff log's integrity, including the comparison with the last daily checkpoint (packages/database/audit-integrity). */
export async function checkAuditIntegrity(): Promise<IntegrityResult> {
  return checkIntegrity(prisma);
}

/** True while any legal hold is active: the retention job then deletes no logs. */
export async function activeLegalHolds(): Promise<number> {
  return prisma.legalHold.count({ where: { releasedAt: null } });
}
