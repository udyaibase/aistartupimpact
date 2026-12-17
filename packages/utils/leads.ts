/**
 * Leads: requests sent from the public "Partner with us" and "Feature your story" forms. One set of rules for the
 * website (what can be sent) and the admin (what each status means), so the two never drift apart.
 * No Node imports and no database: also loaded in the browser.
 */

export const LEAD_KINDS = ['PARTNER', 'STORY'] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];
export const LEAD_KIND_LABEL: Record<LeadKind, string> = { PARTNER: 'Partnership', STORY: 'Story feature' };

export const LEAD_STATUSES = ['NEW', 'CONTACTED', 'IN_PROGRESS', 'WON', 'DECLINED'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  NEW: 'New', CONTACTED: 'Contacted', IN_PROGRESS: 'In progress', WON: 'Won', DECLINED: 'Declined',
};
/** Still needs work from the team. */
export const LEAD_OPEN_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'IN_PROGRESS'];

const options = <T extends string>(list: readonly (readonly [T, string])[]) => ({
  values: list.map(([v]) => v) as T[],
  label: Object.fromEntries(list) as Record<T, string>,
});

export const PARTNER_TYPES = options([
  ['SPONSORSHIP', 'Sponsorship'], ['ADVERTISING', 'Advertising'], ['MEDIA_PARTNERSHIP', 'Media partnership'],
  ['EVENT', 'Event partnership'], ['OTHER', 'Something else'],
] as const);
/** Ranges, not a free number: easier to answer, and it sorts leads without asking for an exact figure. */
export const BUDGET_RANGES = options([
  ['UNDER_25K', 'Under ₹25,000'], ['25K_1L', '₹25,000 to ₹1 lakh'], ['1L_5L', '₹1 lakh to ₹5 lakh'],
  ['OVER_5L', 'Over ₹5 lakh'], ['NOT_SURE', 'Not sure yet'],
] as const);
export const TIMELINES = options([
  ['ASAP', 'As soon as possible'], ['THIS_MONTH', 'This month'], ['THIS_QUARTER', 'In the next three months'], ['EXPLORING', 'Just exploring'],
] as const);
export const STORY_CHANNELS = options([
  ['BOTH', 'Website and LinkedIn'], ['WEBSITE', 'Website only'], ['LINKEDIN', 'LinkedIn only'],
] as const);
export const STORY_STAGES = options([
  ['IDEA', 'Idea or prototype'], ['EARLY', 'Launched, early users'], ['REVENUE', 'Paying customers'], ['FUNDED', 'Funded'], ['BOOTSTRAPPED', 'Bootstrapped and growing'],
] as const);

export const LEAD_LIMITS = {
  name: [2, 100], role: [0, 100], company: [2, 120], phone: [0, 20], website: [0, 300], city: [0, 60],
  message: [20, 3000], headline: [10, 160], story: [80, 4000], traction: [0, 1000], linkCount: 3, note: 2000,
} as const;

/** A short reference to quote in emails: "LD-1A2B3C4D". */
export const leadReference = (id: string) => `LD-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;

export type LeadInput = {
  kind: LeadKind; name: string; email: string; phone: string | null; role: string | null; company: string;
  website: string | null; message: string; canContact: true;
  details: Record<string, string | string[]>;
};
export type LeadResult = { ok: true; lead: LeadInput } | { ok: false; field: string; error: string };

/** Only text and numbers are text. An object or a list sent in a text field is treated as empty, never converted. */
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
/** A one-line field: line breaks and control characters become spaces, so a name can never carry a second line into an email subject. */
const text = (v: unknown, max: number) => str(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max + 1);
/** A field that may have several lines: line breaks stay, other control characters go. */
const longText = (v: unknown) => str(v).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
const EMAIL = /^[^\s@<>()"',;:\\]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
/** "example.com" becomes "https://example.com". Whether it is a real public address is checked on the server. */
export const withScheme = (v: string) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v);

/**
 * Check and tidy what a form sent. Pure: the same function runs in the browser (to show the error at the field) and
 * on the server (where it is the one that counts). It checks shape and length only; bots, blocked email domains
 * and whether a web address is public are the server's job.
 */
export function cleanLead(raw: unknown): LeadResult {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const fail = (field: string, error: string): LeadResult => ({ ok: false, field, error });
  const L = LEAD_LIMITS;
  const kind = r.kind as LeadKind;
  if (!LEAD_KINDS.includes(kind)) return fail('kind', 'Unknown form.');

  const name = text(r.name, L.name[1]);
  if (name.length < L.name[0]) return fail('name', 'Enter your name.');
  if (name.length > L.name[1]) return fail('name', `Keep your name under ${L.name[1]} characters.`);
  const email = text(r.email, 254).toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return fail('email', 'Enter a valid email address.');
  const phone = text(r.phone, L.phone[1]);
  if (phone && !/^\+?[0-9][0-9 ()-]{6,19}$/.test(phone)) return fail('phone', 'Enter a phone number with digits only, or leave it empty.');
  const role = text(r.role, L.role[1]);
  if (role.length > L.role[1]) return fail('role', `Keep your role under ${L.role[1]} characters.`);
  const company = text(r.company, L.company[1]);
  if (company.length < L.company[0]) return fail('company', kind === 'STORY' ? 'Enter your startup’s name.' : 'Enter your company’s name.');
  if (company.length > L.company[1]) return fail('company', `Keep the name under ${L.company[1]} characters.`);
  const website = withScheme(text(r.website, L.website[1]));
  if (website.length > L.website[1]) return fail('website', 'That web address is too long.');
  if (kind === 'STORY' && !website) return fail('website', 'Enter your startup’s website.');
  if (r.canContact !== true) return fail('canContact', 'Tick the box so we may reply to you.');

  const details: Record<string, string | string[]> = {};
  let message: string;
  if (kind === 'PARTNER') {
    const type = str(r.partnerType);
    if (!(PARTNER_TYPES.values as string[]).includes(type)) return fail('partnerType', 'Choose what kind of partnership.');
    const budget = str(r.budget);
    if (!(BUDGET_RANGES.values as string[]).includes(budget)) return fail('budget', 'Choose a budget range.');
    const timeline = str(r.timeline);
    if (!(TIMELINES.values as string[]).includes(timeline)) return fail('timeline', 'Choose a timeline.');
    message = longText(r.message);
    if (message.length < L.message[0]) return fail('message', `Tell us a little more (at least ${L.message[0]} characters).`);
    if (message.length > L.message[1]) return fail('message', `Keep it under ${L.message[1].toLocaleString('en-IN')} characters.`);
    Object.assign(details, { partnerType: type, budget, timeline });
  } else {
    const channel = str(r.channel);
    if (!(STORY_CHANNELS.values as string[]).includes(channel)) return fail('channel', 'Choose where you would like to be featured.');
    const stage = str(r.stage);
    if (!(STORY_STAGES.values as string[]).includes(stage)) return fail('stage', 'Choose your stage.');
    const city = text(r.city, L.city[1]);
    if (city.length > L.city[1]) return fail('city', `Keep the city under ${L.city[1]} characters.`);
    const headline = text(r.headline, L.headline[1]);
    if (headline.length < L.headline[0]) return fail('headline', `Write your story in one line (at least ${L.headline[0]} characters).`);
    if (headline.length > L.headline[1]) return fail('headline', `Keep the one-line story under ${L.headline[1]} characters.`);
    message = longText(r.story);
    if (message.length < L.story[0]) return fail('story', `Tell us the story (at least ${L.story[0]} characters).`);
    if (message.length > L.story[1]) return fail('story', `Keep the story under ${L.story[1].toLocaleString('en-IN')} characters.`);
    const traction = longText(r.traction);
    if (traction.length > L.traction[1]) return fail('traction', `Keep this under ${L.traction[1].toLocaleString('en-IN')} characters.`);
    const links = (Array.isArray(r.links) ? r.links.slice(0, 20) : str(r.links).split(/\s+/)).map((l) => withScheme(text(l, L.website[1]))).filter(Boolean);
    if (links.length > L.linkCount) return fail('links', `Add up to ${L.linkCount} links.`);
    if (links.some((l) => l.length > L.website[1])) return fail('links', 'One of the links is too long.');
    if (r.confirmTrue !== true) return fail('confirmTrue', 'Confirm that the story is true and yours to share.');
    Object.assign(details, { channel, stage, city, headline, traction, links });
  }
  return { ok: true, lead: { kind, name, email, phone: phone || null, role: role || null, company, website: website || null, message, canContact: true, details } };
}
