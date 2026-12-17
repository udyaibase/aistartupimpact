/**
 * What a person may save as their social links and picture on their profile.
 *
 * These are shown as links and as an image on pages other people open, so they are checked when saved, not when
 * shown: a link must be an https address on the site it claims to be (a "LinkedIn" link that points somewhere else
 * is how people get tricked), and the picture must be one uploaded to our own storage (an address on someone
 * else's server would let that server see every visitor who opens the profile).
 */

export const SOCIAL_FIELDS = ['twitter', 'linkedin', 'instagram', 'facebook', 'github'] as const;
export type SocialField = (typeof SOCIAL_FIELDS)[number];

const SITES: Record<SocialField, { label: string; hosts: string[]; fromHandle: (h: string) => string }> = {
  twitter: { label: 'Twitter / X', hosts: ['x.com', 'twitter.com'], fromHandle: (h) => `https://x.com/${h}` },
  linkedin: { label: 'LinkedIn', hosts: ['linkedin.com'], fromHandle: (h) => `https://www.linkedin.com/in/${h}` },
  instagram: { label: 'Instagram', hosts: ['instagram.com'], fromHandle: (h) => `https://instagram.com/${h}` },
  facebook: { label: 'Facebook', hosts: ['facebook.com', 'fb.com'], fromHandle: (h) => `https://facebook.com/${h}` },
  github: { label: 'GitHub', hosts: ['github.com'], fromHandle: (h) => `https://github.com/${h}` },
};

const MAX_LENGTH = 200;
/** A bare user name, with or without the @: letters, digits, dot, dash and underscore. */
const HANDLE = /^@?([A-Za-z0-9_][A-Za-z0-9_.-]{0,49})$/;

export type CleanLink = { ok: true; value: string | null } | { ok: false; error: string };

/**
 * One social link as it will be stored: null when left empty, the tidy https address when it is fine, or the reason
 * it is refused. A bare user name ("@asha" or "asha") is turned into the full address, since many people type that.
 */
export function cleanSocialLink(field: SocialField, raw: unknown): CleanLink {
  const site = SITES[field];
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (typeof raw !== 'string') return { ok: false, error: `Enter your ${site.label} link.` };
  const text = raw.trim();
  if (!text) return { ok: true, value: null };
  if (text.length > MAX_LENGTH) return { ok: false, error: `Your ${site.label} link is too long.` };

  const handle = text.match(HANDLE);
  if (handle && !text.includes('.com')) return { ok: true, value: site.fromHandle(handle[1]) };

  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
  } catch {
    return { ok: false, error: `Enter a full ${site.label} link, like ${site.fromHandle('yourname')}.` };
  }
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:' || url.username || url.password || url.port) {
    return { ok: false, error: `Enter a full ${site.label} link, like ${site.fromHandle('yourname')}.` };
  }
  // "www.", "m.", "mobile." and a country prefix such as "in." (LinkedIn) are the same site. The prefix is dropped
  // only when what is left is the site itself, so a short name like "fb.com" is not read as ".com".
  const host = url.hostname.toLowerCase();
  const [first, ...rest] = host.split('.');
  const onSite = site.hosts.includes(host) || (/^(www|m|mobile|[a-z]{2})$/.test(first) && site.hosts.includes(rest.join('.')));
  if (!onSite) {
    return { ok: false, error: `That is not a ${site.label} link. It should start with https://${site.hosts[0]}/` };
  }
  if (url.pathname === '/' || url.pathname === '') {
    return { ok: false, error: `Add your own ${site.label} page, like ${site.fromHandle('yourname')}.` };
  }
  url.hash = '';
  return { ok: true, value: url.href };
}

/** The hosts our own uploads are served from. */
function mediaHosts(): string[] {
  const hosts = ['media.udyaibase.com', 'pub-5a271e4327a5417daf0699e16055d515.r2.dev'];
  try { if (process.env.R2_PUBLIC_URL) hosts.push(new URL(process.env.R2_PUBLIC_URL).hostname); } catch { /* not set */ }
  return hosts;
}

/**
 * A founder's photo: one we host, or the one from their Google account (set when they sign in with Google).
 * An address typed in by hand could point anywhere, and it would be loaded by everyone who views the profile.
 */
export function isAllowedAvatarUrl(raw: unknown): boolean {
  if (isOwnMediaUrl(raw)) return true;
  if (typeof raw !== 'string' || raw.length > 1000) return false;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && (host === 'googleusercontent.com' || host.endsWith('.googleusercontent.com'));
  } catch {
    return false;
  }
}

/** True for a picture that was uploaded to our own storage: the only kind a profile picture may be. */
export function isOwnMediaUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length > 500) return false;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port && mediaHosts().includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}
