import { sql } from '@/lib/db';
import { isOwnMediaUrl } from '@/lib/own-media';

/**
 * Server checks for a review of a tool or a startup. Server actions can be called with any data, so the form's own
 * limits don't count. Reviews are shown as plain text; these checks keep them short, readable and free of control
 * characters, and keep the "proof" picture to one uploaded through our own media upload.
 */
export const REVIEW_TITLE_MAX = 80;
export const REVIEW_BODY_MAX = 500;

export type CheckedReview =
  | { ok: true; rating: number; title: string; body: string; proofImageUrl: string | null }
  | { ok: false; error: string };

// Control characters other than a line break (body) are never part of a review.
const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f\u0085\u2028\u2029]/;

export function checkReview(data: { rating?: unknown; title?: unknown; body?: unknown; proofImageUrl?: unknown }): CheckedReview {
  const rating = Number(data.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false, error: 'Choose a rating from 1 to 5 stars.' };
  if (typeof data.title !== 'string' || typeof data.body !== 'string') return { ok: false, error: 'Add a title and your review.' };
  const title = data.title.trim().replace(/ {2,}/g, ' ');
  const body = data.body.replace(/\r\n?/g, '\n').trim();
  if (title.length < 2) return { ok: false, error: 'Add a short title for your review.' };
  if (title.length > REVIEW_TITLE_MAX) return { ok: false, error: `The title must be ${REVIEW_TITLE_MAX} characters or fewer.` };
  if (body.length < 10) return { ok: false, error: 'Tell us a little more: at least 10 characters.' };
  if (body.length > REVIEW_BODY_MAX) return { ok: false, error: `The review must be ${REVIEW_BODY_MAX} characters or fewer.` };
  if (CONTROL.test(title) || title.includes('\n') || CONTROL.test(body)) return { ok: false, error: 'Your review contains characters we can’t accept. Please retype it as plain text.' };
  if ((body.match(/\n/g)?.length ?? 0) > 10) return { ok: false, error: 'Please use fewer line breaks.' };

  let proofImageUrl: string | null = null;
  if (data.proofImageUrl !== undefined && data.proofImageUrl !== null && data.proofImageUrl !== '') {
    if (typeof data.proofImageUrl !== 'string' || data.proofImageUrl.length > 500 || !isOwnMediaUrl(data.proofImageUrl)) {
      return { ok: false, error: 'Upload the proof picture here instead of pasting a link.' };
    }
    proofImageUrl = data.proofImageUrl;
  }
  return { ok: true, rating, title, body, proofImageUrl };
}

/**
 * Whether a new review from this person goes live at once. Only someone who already has a review our team approved
 * is trusted that far; everyone else waits in the admin review list. (It used to go live for any account older
 * than 48 hours, which a patient throwaway account passes.)
 */
export async function reviewStatusFor(userId: string): Promise<'APPROVED' | 'PENDING'> {
  const rows = await sql`
    SELECT 1 FROM "ToolReview" WHERE "userId" = ${userId} AND status = 'APPROVED'
    UNION ALL
    SELECT 1 FROM "StartupReview" WHERE "userId" = ${userId} AND status = 'APPROVED'
    LIMIT 1
  `;
  return rows.length > 0 ? 'APPROVED' : 'PENDING';
}
