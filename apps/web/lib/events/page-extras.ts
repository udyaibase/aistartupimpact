/**
 * The three optional parts of a public event page that the host writes: "What you'll get", "Who should attend"
 * and FAQs. One place decides how many there can be and how long, for the form, the server and the page.
 */
export type EventFaq = { q: string; a: string };

export const EXTRAS_LIMITS = { highlights: 8, highlightChars: 80, audience: 10, audienceChars: 40, faqs: 8, questionChars: 150, answerChars: 600 };

const line = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A list of short lines: blanks and repeats dropped, each line and the list itself cut to size. */
export function cleanLines(value: unknown, maxItems: number, maxChars: number): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    const text = typeof item === 'string' ? line(item, maxChars) : '';
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

/** FAQs with both a question and an answer; half-filled rows are dropped. */
export function cleanFaqs(value: unknown): EventFaq[] {
  if (!Array.isArray(value)) return [];
  const out: EventFaq[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const q = line((item as { q?: unknown }).q, EXTRAS_LIMITS.questionChars);
    const a = String((item as { a?: unknown }).a ?? '').trim().slice(0, EXTRAS_LIMITS.answerChars);
    if (!q || !a) continue;
    out.push({ q, a });
    if (out.length >= EXTRAS_LIMITS.faqs) break;
  }
  return out;
}
