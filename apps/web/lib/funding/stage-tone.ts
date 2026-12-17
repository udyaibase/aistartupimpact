/**
 * The colour of the small pill that names a funding round, the same on the funding pages and the startups page:
 * early rounds amber, Series A violet, later rounds green, anything else grey.
 */
const TONE = {
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/10 dark:text-violet-300',
  green: 'bg-green-50 text-green-700 dark:bg-green-500/10 dark:text-green-300',
  gray: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
};

export function stageTone(roundType: string | null | undefined): string {
  const t = String(roundType || '').toUpperCase().replace(/[\s-]+/g, '_');
  if (/SERIES_A/.test(t)) return TONE.violet;
  if (/SERIES_[B-Z]|GROWTH|PUBLIC/.test(t)) return TONE.green;
  if (/SEED|ANGEL/.test(t)) return TONE.amber;
  return TONE.gray;
}
