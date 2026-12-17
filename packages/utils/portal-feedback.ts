/**
 * Feedback and feature requests sent from inside a portal. One set of rules for the portals (what can be sent)
 * and the admin (what each status means), so the two never drift apart. No Node imports: also loaded in the browser.
 */

export const FEEDBACK_PORTALS = ['FOUNDER', 'EMPLOYER', 'ORGANIZER'] as const;
export type FeedbackPortal = (typeof FEEDBACK_PORTALS)[number];
export const FEEDBACK_PORTAL_LABEL: Record<FeedbackPortal, string> = {
  FOUNDER: 'Founder portal', EMPLOYER: 'Hiring portal', ORGANIZER: 'Events portal',
};

export const FEEDBACK_KINDS = ['FEATURE', 'IMPROVEMENT', 'PROBLEM', 'PRAISE'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const FEEDBACK_KIND_LABEL: Record<FeedbackKind, string> = {
  FEATURE: 'Feature request', IMPROVEMENT: 'Could be better', PROBLEM: 'Not working', PRAISE: 'Something I like',
};
/** What to write, shown under the choice in the form. */
export const FEEDBACK_KIND_HELP: Record<FeedbackKind, string> = {
  FEATURE: 'Something you wish the portal could do.',
  IMPROVEMENT: 'Something that works but is slow, confusing or awkward.',
  PROBLEM: 'Something that is broken or gives the wrong result.',
  PRAISE: 'Something that works well for you, so we keep it.',
};

export const FEEDBACK_STATUSES = ['NEW', 'REVIEWING', 'PLANNED', 'DONE', 'NOT_PLANNED'] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
/** As the team sees it in the admin. */
export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = {
  NEW: 'New', REVIEWING: 'Under review', PLANNED: 'Planned', DONE: 'Done', NOT_PLANNED: 'Not planned',
};
/** As the sender sees it in their portal. */
export const FEEDBACK_STATUS_FOR_SENDER: Record<FeedbackStatus, string> = {
  NEW: 'Received', REVIEWING: 'Under review', PLANNED: 'Planned', DONE: 'Done', NOT_PLANNED: 'Not planned for now',
};
/** Still needs a decision from the team. */
export const FEEDBACK_OPEN_STATUSES: FeedbackStatus[] = ['NEW', 'REVIEWING'];

export const FEEDBACK_MESSAGE_MIN = 10;
export const FEEDBACK_MESSAGE_MAX = 2000;
export const FEEDBACK_REPLY_MAX = 1500;
export const FEEDBACK_NOTE_MAX = 2000;
/** At most this many from one account in a day, so the list stays readable and can't be flooded. */
export const FEEDBACK_DAILY_LIMIT = 10;

export const feedbackReference = (id: string) => `FB-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

export interface FeedbackInput { kind: FeedbackKind; message: string; rating: number | null; fromPath: string | null; canContact: boolean }

/** Only a path inside the same portal is kept as "where they were"; anything else is dropped. */
export function cleanFromPath(raw: unknown, portal: FeedbackPortal): string | null {
  if (typeof raw !== 'string') return null;
  const path = raw.split(/[?#]/)[0].slice(0, 200);
  const root = { FOUNDER: '/founder', EMPLOYER: '/employer', ORGANIZER: '/organizer' }[portal];
  if (!path.startsWith(`${root}/`) || path.includes('//') || path.includes('..')) return null;
  return path.endsWith('/feedback') ? null : path;
}

/** Check what a portal sent. Returns the cleaned input, or a sentence saying what to fix. */
export function validateFeedback(body: any, portal: FeedbackPortal): { ok: true; data: FeedbackInput } | { ok: false; error: string } {
  const kind = String(body?.kind || '');
  if (!(FEEDBACK_KINDS as readonly string[]).includes(kind)) return { ok: false, error: 'Choose what kind of feedback this is.' };
  const message = typeof body?.message === 'string' ? body.message.replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim() : '';
  if (message.length < FEEDBACK_MESSAGE_MIN) return { ok: false, error: `Tell us a little more (at least ${FEEDBACK_MESSAGE_MIN} characters).` };
  if (message.length > FEEDBACK_MESSAGE_MAX) return { ok: false, error: `Keep it under ${FEEDBACK_MESSAGE_MAX.toLocaleString('en-IN')} characters.` };
  let rating: number | null = null;
  if (body?.rating !== null && body?.rating !== undefined && body?.rating !== '') {
    const n = Number(body.rating);
    if (!Number.isInteger(n) || n < 1 || n > 5) return { ok: false, error: 'The rating must be from 1 to 5.' };
    rating = n;
  }
  return { ok: true, data: { kind: kind as FeedbackKind, message, rating, fromPath: cleanFromPath(body?.fromPath, portal), canContact: body?.canContact !== false } };
}
