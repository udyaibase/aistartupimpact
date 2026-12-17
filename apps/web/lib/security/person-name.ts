/**
 * The one rule for a person's name, wherever an account takes one (sign-up, profile, onboarding, Google sign-in).
 * Names are shown on public pages and put into email subjects and bodies, so they are kept to what a name is:
 * letters (any language), digits, spaces and a few marks. No line breaks, no < >, no @ : / and nothing that could
 * read as a link, an email header or code.
 */
export const NAME_MIN = 2;
export const NAME_MAX = 80;

const ALLOWED = /^[\p{L}\p{M}\p{N} .,'’()&-]+$/u;
const HAS_LETTER = /\p{L}/u;

/** Trimmed, with runs of spaces collapsed. Line breaks and tabs are NOT folded into spaces: they fail the rule. */
export function cleanPersonName(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/ {2,}/g, ' ') : '';
}

/** Why this can't be a name, as a sentence for the person, or null when it is fine. */
export function personNameProblem(value: unknown, label = 'Name'): string | null {
  if (typeof value !== 'string') return `${label} is required.`;
  const name = cleanPersonName(value);
  if (name.length < NAME_MIN) return `${label} must be at least ${NAME_MIN} characters.`;
  if (name.length > NAME_MAX) return `${label} must be ${NAME_MAX} characters or fewer.`;
  if (!ALLOWED.test(name) || !HAS_LETTER.test(name)) return `${label} can only contain letters, numbers, spaces and . , ' - ( ) &`;
  return null;
}

/** For names we are handed rather than asked for (Google sign-in): the name when it passes, otherwise the fallback. */
export function personNameOr(value: unknown, fallback: string): string {
  return personNameProblem(value) ? fallback : cleanPersonName(value);
}

/** A stand-in name from an email address (its part before the @, cleaned), for accounts that arrive without one. */
export function nameFromEmail(email: string): string {
  const local = String(email ?? '').split('@')[0].replace(/[^\p{L}\p{N} .'-]+/gu, ' ').trim().replace(/ {2,}/g, ' ').slice(0, NAME_MAX);
  return personNameProblem(local) ? 'Member' : local;
}
