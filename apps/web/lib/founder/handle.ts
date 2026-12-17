/**
 * Founder handles: the last part of a public founder page's address (/founders/<handle>). Plain rules, no database,
 * so the form, the API and the tests all agree.
 */
export const HANDLE_MIN = 3;
export const HANDLE_MAX = 30;

/** Words a handle can't be: they'd collide with pages or read as official. */
export const RESERVED_HANDLES = new Set([
  'admin', 'api', 'new', 'edit', 'founder', 'founders', 'settings', 'sitemap', 'sitemap.xml', 'udyaibase', 'support',
  'help', 'about', 'null', 'undefined', 'official', 'team', 'staff', 'moderator', 'all', 'search',
]);

/** "Asha Rao!" -> "asha-rao". Lower case, letters and digits, single hyphens, no hyphen at either end. */
export function toHandle(input: string): string {
  // Hyphens are trimmed by hand: the patterns that did it (/^-+|-+$/) could be made to run slowly by a long run of them.
  const trim = (s: string) => {
    let a = 0, b = s.length;
    while (a < b && s[a] === '-') a++;
    while (b > a && s[b - 1] === '-') b--;
    return s.slice(a, b);
  };
  const cleaned = String(input ?? '').slice(0, 500)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  return trim(trim(cleaned).slice(0, HANDLE_MAX));
}

/** Why a handle can't be used, in words for the founder, or null when it's fine. Says nothing about whether it's taken. */
export function handleProblem(handle: string): string | null {
  if (handle.length < HANDLE_MIN) return `Use at least ${HANDLE_MIN} characters.`;
  if (handle.length > HANDLE_MAX) return `Use ${HANDLE_MAX} characters or fewer.`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(handle)) return 'Use lower-case letters, numbers and single hyphens only.';
  if (RESERVED_HANDLES.has(handle)) return 'That one is reserved. Try another.';
  return null;
}

/** The public address of a founder's page. */
export const founderPath = (handle: string) => `/founders/${handle}`;

export const HEADLINE_MAX = 120;
export const CITY_MAX = 60;
export const EXPERTISE_MAX_ITEMS = 8;
export const EXPERTISE_ITEM_MAX = 30;

/** Up to eight short topics, trimmed, no duplicates (ignoring case), no angle brackets. */
export function cleanExpertise(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const item = String(raw ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, EXPERTISE_ITEM_MAX);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length === EXPERTISE_MAX_ITEMS) break;
  }
  return out;
}

/** What a founder can say they're open to hearing about. A fixed list, so the page can label and link each one. */
export const OPEN_TO = {
  HIRING: 'Hiring',
  FUNDRAISING: 'Fundraising',
  PARTNERSHIPS: 'Partnerships',
  CUSTOMERS: 'Pilot customers',
  SPEAKING: 'Speaking',
  MENTORING: 'Mentoring',
} as const;
export type OpenTo = keyof typeof OPEN_TO;

/** Only values from the list, each once, in the list's order. */
export function cleanOpenTo(input: unknown): OpenTo[] {
  if (!Array.isArray(input)) return [];
  const asked = new Set(input.map((v) => String(v ?? '').toUpperCase()));
  return (Object.keys(OPEN_TO) as OpenTo[]).filter((k) => asked.has(k));
}
