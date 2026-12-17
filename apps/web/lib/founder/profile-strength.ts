/**
 * What a founder's own profile and their startup's profile are still missing, and how complete they are.
 * One list, used by the dashboard card and by the reminder emails, so both always say the same thing.
 * Plain rules with no database. Every "benefit" line states only what the site really does.
 */

export type StartupFields = { slug?: string | null; logoUrl: string | null; description: string | null; foundersData: unknown; linkedinUrl: string | null; headquartersCity: string | null };
/** Every field the public founder page shows that most founders can fill. X, GitHub, a personal site and a previous company stay optional: not everyone has them. */
export type FounderFields = { avatar: string | null; bio: string | null; linkedin: string | null; headline?: string | null; city?: string | null; expertise?: string[] | null; openTo?: string[] | null };

export type StrengthItem = {
  key: string;
  /** What to do, as a short instruction. */
  label: string;
  /** Why it is worth doing: only what the site really shows or does with it. */
  benefit: string;
  /** The same thing in words for a sentence ("a logo"). */
  phrase: string;
  href: string;
  done: boolean;
};

const DESCRIPTION_MIN = 100;

export function startupItems(s: StartupFields): StrengthItem[] {
  const href = s.slug ? `/founder/startups/${s.slug}` : '/founder/startups';
  return [
    { key: 'startup-logo', label: 'Add your logo', benefit: 'Shown on your profile and in the directory.', phrase: 'a logo', href, done: !!s.logoUrl },
    { key: 'startup-description', label: 'Write a fuller description', benefit: 'Tells visitors what you do and who it is for.', phrase: 'a full description', href, done: (s.description ?? '').trim().length >= DESCRIPTION_MIN },
    { key: 'startup-founders', label: 'Add your founders', benefit: 'Visitors want to know who is behind it.', phrase: 'your founders', href, done: Array.isArray(s.foundersData) && s.foundersData.length > 0 },
    { key: 'startup-linkedin', label: 'Add your LinkedIn page', benefit: 'Lets visitors check that you are real.', phrase: 'your LinkedIn page', href, done: !!s.linkedinUrl },
    { key: 'startup-city', label: 'Add your city', benefit: 'Lists you under your city in the directory.', phrase: 'your city', href, done: !!s.headquartersCity },
  ];
}

export function founderItems(f: FounderFields): StrengthItem[] {
  // Everything shown on the founder page is edited on the profile's first tab, "Founder page" (photo included).
  // The "Account" tab has its own bio and links, which the founder page does not use.
  const href = '/founder/profile';
  const publicTab = href;
  return [
    { key: 'founder-photo', label: 'Add your photo', benefit: 'Shown on your founder page and next to your startup.', phrase: 'a photo', href, done: !!f.avatar },
    { key: 'founder-headline', label: 'Add a headline', benefit: 'One line under your name. People can search founders by it.', phrase: 'a headline', href: publicTab, done: (f.headline ?? '').trim().length > 0 },
    { key: 'founder-bio', label: 'Write a short bio', benefit: 'Two sentences is enough.', phrase: 'a short bio', href, done: (f.bio ?? '').trim().length > 0 },
    { key: 'founder-city', label: 'Add your city', benefit: 'People can filter founders by city.', phrase: 'your city', href: publicTab, done: (f.city ?? '').trim().length > 0 },
    { key: 'founder-expertise', label: 'Add your expertise', benefit: 'People can filter founders by topic.', phrase: 'your expertise', href: publicTab, done: (f.expertise ?? []).length > 0 },
    { key: 'founder-linkedin', label: 'Add your LinkedIn', benefit: 'Shown on your founder page.', phrase: 'your LinkedIn', href, done: !!f.linkedin },
    { key: 'founder-open-to', label: 'Say what you are open to', benefit: 'Shown on your founder page, so the right people reach out.', phrase: 'your “open to” choices', href: publicTab, done: (f.openTo ?? []).length > 0 },
  ];
}

/** What a startup's profile is missing, in words for an email. */
export const missingFromStartup = (s: StartupFields): string[] => startupItems(s).filter((i) => !i.done).map((i) => i.phrase);

/** What the founder's own profile is missing, in words for an email. */
export const missingFromFounder = (f: FounderFields): string[] => founderItems(f).filter((i) => !i.done).map((i) => i.phrase);

export type ProfileStrength = { items: StrengthItem[]; missing: StrengthItem[]; done: number; total: number; percent: number };

/** Both profiles together. Without a startup only the founder's own items count. */
export function profileStrength(founder: FounderFields, startup: StartupFields | null): ProfileStrength {
  const items = [...(startup ? startupItems(startup) : []), ...founderItems(founder)];
  const done = items.filter((i) => i.done).length;
  return { items, missing: items.filter((i) => !i.done), done, total: items.length, percent: items.length ? Math.round((done / items.length) * 100) : 100 };
}

/** A profile nobody has edited for this long gets a gentle "still current?" prompt. */
export const STALE_AFTER_DAYS = 90;
