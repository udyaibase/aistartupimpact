/**
 * Requests people make about their own data under the DPDP Act: see it, correct it, erase it, withdraw consent,
 * complain, or name someone to act for them if they die or cannot act. Shared by the public form, which takes
 * the request, and the admin, which tracks it to its reply date.
 */

export const PRIVACY_KINDS = ['ACCESS', 'CORRECTION', 'ERASURE', 'WITHDRAW_CONSENT', 'GRIEVANCE', 'NOMINATION', 'OTHER'] as const;
export type PrivacyKind = (typeof PRIVACY_KINDS)[number];

export const PRIVACY_KIND_LABEL: Record<PrivacyKind, string> = {
  ACCESS: 'Get a copy of my data',
  CORRECTION: 'Correct or update my data',
  ERASURE: 'Delete my data',
  WITHDRAW_CONSENT: 'Withdraw my consent',
  GRIEVANCE: 'Make a complaint',
  NOMINATION: 'Name a nominee',
  OTHER: 'Something else',
};

export const PRIVACY_PORTALS = ['WEBSITE', 'FOUNDER', 'HIRING', 'EVENTS'] as const;
export type PrivacyPortal = (typeof PRIVACY_PORTALS)[number];
export const PRIVACY_PORTAL_LABEL: Record<PrivacyPortal, string> = {
  WEBSITE: 'Website account or newsletter', FOUNDER: 'Founder portal', HIRING: 'Jobs and hiring', EVENTS: 'Events',
};

export const PRIVACY_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED'] as const;
export type PrivacyStatus = (typeof PRIVACY_STATUSES)[number];
export const PRIVACY_STATUS_LABEL: Record<PrivacyStatus, string> = { OPEN: 'New', IN_PROGRESS: 'In progress', RESOLVED: 'Resolved' };

/** What we promise in the privacy policy, and the outer limit the DPDP Rules set for a grievance. */
export const REPLY_DAYS = 30;
export const LEGAL_LIMIT_DAYS = 90;
export const replyDueDate = (from: Date = new Date()) => new Date(from.getTime() + REPLY_DAYS * 86_400_000);

export interface PrivacyRequestInput {
  kind: PrivacyKind; name: string; email: string; portal: PrivacyPortal | null; details: string | null;
  nomineeName: string | null; nomineeEmail: string | null; nomineeRelation: string | null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[<>]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max) : '');

/** Check a request before it is saved. Returns the cleaned request, or what is wrong and on which field. */
export function validatePrivacyRequest(raw: unknown): { ok: true; data: PrivacyRequestInput } | { ok: false; field: string; error: string } {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const kind = r.kind as PrivacyKind;
  if (!PRIVACY_KINDS.includes(kind)) return { ok: false, field: 'kind', error: 'Choose what you need.' };
  const name = text(r.name, 100);
  if (name.length < 2) return { ok: false, field: 'name', error: 'Enter your name.' };
  const email = text(r.email, 200).toLowerCase();
  if (!EMAIL.test(email)) return { ok: false, field: 'email', error: 'Enter the email address you use with Udyaibase.' };
  const portal = PRIVACY_PORTALS.includes(r.portal as PrivacyPortal) ? (r.portal as PrivacyPortal) : null;
  const details = text(r.details, 3000) || null;
  if (kind !== 'NOMINATION' && kind !== 'ACCESS' && kind !== 'ERASURE' && (details?.length ?? 0) < 10) {
    return { ok: false, field: 'details', error: 'Tell us a little more, so we can act on it.' };
  }
  let nomineeName: string | null = null, nomineeEmail: string | null = null, nomineeRelation: string | null = null;
  if (kind === 'NOMINATION') {
    nomineeName = text(r.nomineeName, 100);
    if (nomineeName.length < 2) return { ok: false, field: 'nomineeName', error: 'Enter your nominee’s name.' };
    nomineeEmail = text(r.nomineeEmail, 200).toLowerCase();
    if (!EMAIL.test(nomineeEmail)) return { ok: false, field: 'nomineeEmail', error: 'Enter your nominee’s email address.' };
    if (nomineeEmail === email) return { ok: false, field: 'nomineeEmail', error: 'Your nominee must be a different person.' };
    nomineeRelation = text(r.nomineeRelation, 60) || null;
  }
  return { ok: true, data: { kind, name, email, portal, details, nomineeName, nomineeEmail, nomineeRelation } };
}

/** Days left to reply (negative when late), from the due date. */
export const daysLeft = (dueAt: Date | string, now: Date = new Date()) => Math.ceil((new Date(dueAt).getTime() - now.getTime()) / 86_400_000);
