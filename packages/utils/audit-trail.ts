/**
 * The audit trail: every record of who did what, across the website, the three portals and the admin. Shared by
 * the admin's Audit log screen and the daily retention job so both agree on what a log is and how long it is kept.
 */

/** Staff audit entries are kept this long (privacy policy §5). A legal hold pauses all log deletion. */
export const STAFF_AUDIT_RETENTION_DAYS = 3 * 365;

export const AUDIT_SOURCES = [
  'STAFF', 'SITE_USER', 'FOUNDER', 'PORTAL', 'SIGN_IN', 'TERMS', 'CONSENT', 'NEWSLETTER', 'PRIVACY', 'PAYMENT', 'OWNERSHIP', 'TRANSFER',
  'VERSION', 'APPLICATION', 'EVENT_TEAM', 'CONTENT', 'REPORT', 'EMAIL',
] as const;
export type AuditSource = (typeof AUDIT_SOURCES)[number];

export const AUDIT_SOURCE_LABEL: Record<AuditSource, string> = {
  STAFF: 'Staff (admin)',
  FOUNDER: 'Founder accounts',
  PORTAL: 'Hiring and event portals',
  OWNERSHIP: 'Startup ownership',
  APPLICATION: 'Job applications',
  EVENT_TEAM: 'Event teams',
  CONTENT: 'Founder content',
  SIGN_IN: 'Sign-in sessions',
  EMAIL: 'Emails sent',
  SITE_USER: 'Website accounts',
  TERMS: 'Terms and 18+ acceptance',
  CONSENT: 'Cookie consent',
  NEWSLETTER: 'Newsletter consent',
  PRIVACY: 'Privacy requests',
  PAYMENT: 'Payments and refunds',
  TRANSFER: 'Transfers and account links',
  VERSION: 'Listing and article history',
  REPORT: 'Content reports',
};

export const AUDIT_SOURCE_HELP: Record<AuditSource, string> = {
  STAFF: 'Everything staff created, changed, deleted, exported or viewed in the admin, and staff sign-ins. Tamper-evident.',
  FOUNDER: 'Founder sign-ins and security changes.',
  PORTAL: 'What employers and event hosts did in their portals.',
  OWNERSHIP: 'Who verified, claimed or transferred a startup listing, and how.',
  APPLICATION: 'Each status change on a job application and the email sent with it.',
  EVENT_TEAM: 'What event team members did.',
  CONTENT: 'Founder stories and updates: submitted, edited, reviewed.',
  SIGN_IN: 'Sign-in sessions still on record for website, founder, event host and combined accounts.',
  EMAIL: 'Every email the platform sent: to whom, what kind and whether it was delivered.',
  SITE_USER: 'What website users did with their account: sign-ups, sign-ins and failures, password and email changes, data downloads, and the record of an account being deleted.',
  TERMS: 'When each account accepted the terms and confirmed being 18 or older, and which version.',
  CONSENT: 'Each cookie choice made on the website. Visitors are anonymous, so search by date.',
  NEWSLETTER: 'Newsletter sign-ups with the wording agreed to, and unsubscribes.',
  PRIVACY: 'Requests people sent about their own data, and how each was closed.',
  PAYMENT: 'Payments and refunds for advertising, hiring plans, event plans and event tickets.',
  TRANSFER: 'Ownership transfers of startups and event workspaces, and website accounts linked to a portal.',
  VERSION: 'Earlier versions of listings and articles and who changed them.',
  REPORT: 'Reports people filed about content, and what was decided.',
};

export interface AuditTrailFilter { sources: AuditSource[]; q: string; from: string | null; to: string | null }

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Cleans what the screen sends: known sources only, a short search, real dates. Never throws. */
export function sanitizeAuditFilter(raw: unknown): AuditTrailFilter {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const picked = Array.isArray(o.sources) ? o.sources.filter((s): s is AuditSource => (AUDIT_SOURCES as readonly string[]).includes(String(s))) : [];
  const day = (v: unknown) => (typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  return {
    sources: picked.length ? [...new Set(picked)] : [...AUDIT_SOURCES],
    q: typeof o.q === 'string' ? o.q.trim().slice(0, 120) : '',
    from: day(o.from),
    to: day(o.to),
  };
}

/** A filter in words, for the export record. */
export function describeAuditFilter(f: AuditTrailFilter): string {
  const parts = [
    f.sources.length === AUDIT_SOURCES.length ? 'All logs' : f.sources.map((s) => AUDIT_SOURCE_LABEL[s]).join(', '),
    f.from || f.to ? `${f.from ?? 'the start'} to ${f.to ?? 'today'}` : 'all dates',
  ];
  if (f.q) parts.push(`matching "${f.q}"`);
  return parts.join('; ');
}

export interface IntegrityResult { ok: boolean; entries: number; firstSeq: number | null; lastSeq: number | null; headHash: string | null; broken: number[]; checkpointProblem?: string | null; lastCheckpointAt?: string | null }

/** The integrity result in one plain sentence. */
export function integritySentence(r: IntegrityResult): string {
  if (!r.entries) return 'The staff audit log has no entries yet.';
  if (r.ok) return `All ${r.entries.toLocaleString('en-IN')} staff audit entries (no. ${r.firstSeq} to ${r.lastSeq}) are intact: none has been changed or removed${r.lastCheckpointAt ? `, and the log still matches its last daily checkpoint (${r.lastCheckpointAt.slice(0, 10)})` : ' from the middle'}.`;
  if (r.broken.length) return `Warning: ${r.broken.length} staff audit ${r.broken.length === 1 ? 'entry does' : 'entries do'} not match the chain (first at no. ${r.broken[0]}). An entry was changed or removed.`;
  return `Warning: ${r.checkpointProblem ?? 'the log does not match its last daily checkpoint.'}`;
}

/** The text file that goes with an exported CSV: who produced it, when, what it covers and the file's fingerprint. */
export function exportRecordText(o: { producedBy: string; producedAt: Date; filter: AuditTrailFilter; rows: number; capped: boolean; fileName: string; sha256: string; integrity: IntegrityResult }): string {
  return [
    'UDYAIBASE AUDIT LOG EXPORT RECORD',
    '',
    `File: ${o.fileName}`,
    `SHA-256 of the file: ${o.sha256}`,
    `Rows: ${o.rows}${o.capped ? ' (the export limit was reached; narrow the dates to get the rest)' : ''}`,
    `Covers: ${describeAuditFilter(o.filter)}`,
    `Produced by: ${o.producedBy}`,
    `Produced at: ${o.producedAt.toISOString()} (UTC)`,
    '',
    'Staff audit log integrity at the time of export:',
    integritySentence(o.integrity),
    o.integrity.headHash ? `Latest entry: no. ${o.integrity.lastSeq}, hash ${o.integrity.headHash}` : '',
    '',
    'How to check the file: compute the SHA-256 of the CSV file. It must equal the value above. This export is also',
    'recorded in the staff audit log with the same value.',
    '',
    'Times in the file are in UTC. Records are produced from the Udyaibase database in the ordinary course of business.',
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

/** What a website user can do with their account that goes on record (WebUserActivityLog). */
export const WEB_USER_ACTIVITIES = [
  'signed_up', 'signed_in', 'sign_in_failed', 'signed_out', 'password_changed', 'email_change_requested', 'email_changed',
  'two_step_enabled', 'two_step_disabled', 'two_step_failed', 'terms_accepted', 'data_downloaded', 'session_ended', 'account_deleted',
] as const;
export type WebUserActivity = (typeof WEB_USER_ACTIVITIES)[number];

/** Site user activity is kept this long; the record that an account was deleted is kept as long as staff audit entries. */
export const WEB_USER_ACTIVITY_RETENTION_DAYS = 365;

/** Same shape as `x@y.z`, checked without a regular expression so a long hostile string cannot slow it down. */
function looksLikeEmail(v: string): boolean {
  if (v.length < 5 || v.length > 254 || /\s/.test(v)) return false;
  const at = v.indexOf('@');
  if (at < 1 || at !== v.lastIndexOf('@')) return false;
  const dot = v.lastIndexOf('.');
  return dot > at + 1 && dot < v.length - 1;
}

/**
 * A keyed fingerprint of an email address: the same address always gives the same value, but the value cannot be
 * turned back into the address without the server's key. It lets a deleted account's records be found by the
 * email the person gives us, without the email being stored. `hmac` is injected so this file stays free of Node
 * imports (it is also loaded in the browser for the labels above).
 */
export function emailFingerprint(email: string, hmac: (text: string) => string): string | null {
  const clean = email.trim().toLowerCase();
  return looksLikeEmail(clean) ? hmac(`audit-email:${clean}`).slice(0, 32) : null;
}
