/**
 * Looking a company up by name before it is added, the way directories do: "is it already here?".
 * Plain rules with no database, so the form, the server and the tests agree.
 */

/** Words that say what kind of company it is, not which one: "Acme AI Pvt Ltd" and "Acme" are the same search. */
const FILLER = new Set([
  'pvt', 'private', 'ltd', 'limited', 'llp', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company',
  'technologies', 'technology', 'tech', 'labs', 'lab', 'solutions', 'systems', 'india', 'the',
]);

export const NAME_LOOKUP_MIN = 3;
export const NAME_LOOKUP_MAX_RESULTS = 5;

/**
 * What a name is matched on: lower case, letters and digits only, filler words dropped.
 * "Krishi Mitra AI Pvt. Ltd." -> "krishimitraai". Empty when nothing searchable is left.
 */
export function nameKey(name: unknown): string {
  const words = String(name ?? '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const kept = words.filter((w) => !FILLER.has(w));
  // A name made only of filler words ("The Company") is still searched as typed.
  return (kept.length ? kept : words).join('').slice(0, 60);
}

/** Long enough to search: short keys would match half the directory. */
export const canLookUpName = (name: unknown): boolean => nameKey(name).length >= NAME_LOOKUP_MIN;

export type NameMatch = {
  id: string; name: string; slug: string; city: string | null; domain: string | null;
  verified: boolean; mine: boolean;
  /** The same name once filler words and punctuation are ignored. */
  exact: boolean;
};
