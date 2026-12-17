import { prisma } from "@udyaibase/database";
import { settingsMark } from "@/lib/settings-fresh";
import { cache } from "react";
import { isWhatsappChannelUrl } from "@/lib/whatsapp-channel";

export interface SeoConfig {
  metaTitle: string;
  metaDescription: string;
  canonicalDomain: string;
  twitterHandle: string;
  gaId: string;
  gscVerification: string;
  noindex: boolean;
  autoSitemap: boolean;
  contactEmail: string;
  socialTwitter: string;
  socialLinkedin: string;
  socialInstagram: string;
  socialFacebook: string;
  socialYoutube: string;
  /** WhatsApp jobs channel invite link; '' when not set (the prompts stay hidden). */
  socialWhatsappChannel: string;
}

const SEO_KEYS = [
  "metaTitle", "metaDescription", "canonicalDomain",
  "seo_twitterHandle", "seo_gaId", "seo_gscVerification", "seo_noindex",
  "autoSitemap", "contactEmail",
  "socialTwitter", "socialLinkedin", "socialInstagram", "socialFacebook", "socialYoutube", "socialWhatsappChannel",
];

const DEFAULTS: SeoConfig = {
  metaTitle: "Udyaibase – AI Jobs, Startups, Tools & Events in India",
  metaDescription: "Find AI jobs, startups, tools, events and funding rounds in India on Udyaibase. One free place for founders, job seekers and builders in Indian AI.",
  canonicalDomain: "https://udyaibase.com",
  twitterHandle: "@aikitstartup",
  gaId: "",
  gscVerification: "",
  noindex: false,
  autoSitemap: true,
  contactEmail: "hello@udyaibase.com",
  socialTwitter: "https://x.com/udyaibase",
  socialLinkedin: "https://www.linkedin.com/company/udyaibase/",
  socialInstagram: "https://www.instagram.com/udyaibase/",
  socialFacebook: "https://facebook.com/udyaibase",
  socialYoutube: "https://www.youtube.com/@udyaibase",
  socialWhatsappChannel: "",
};

/** Read the settings from the database. Null when the read fails. */
async function readSeoConfig(): Promise<SeoConfig | null> {
  try {
    const placeholders = SEO_KEYS.map((_, i) => `$${i + 1}`).join(', ');
    const settings = await prisma.$queryRawUnsafe<Array<{ key: string; value: string }>>(
      `SELECT key, value::text FROM "SiteSetting" WHERE key IN (${placeholders})`,
      ...SEO_KEYS
    );

    const map: Record<string, any> = {};
    for (const s of settings) {
      try { map[s.key] = JSON.parse(s.value); } catch { map[s.key] = s.value; }
    }

    return {
      metaTitle: (map.metaTitle as string) || DEFAULTS.metaTitle,
      metaDescription: (map.metaDescription as string) || DEFAULTS.metaDescription,
      canonicalDomain: (map.canonicalDomain as string) || DEFAULTS.canonicalDomain,
      twitterHandle: (map.seo_twitterHandle as string) || DEFAULTS.twitterHandle,
      gaId: (map.seo_gaId as string) || DEFAULTS.gaId,
      gscVerification: (map.seo_gscVerification as string) || DEFAULTS.gscVerification,
      noindex: map.seo_noindex === true,
      autoSitemap: map.autoSitemap !== false,
      contactEmail: (map.contactEmail as string) || DEFAULTS.contactEmail,
      socialTwitter: (map.socialTwitter as string) || DEFAULTS.socialTwitter,
      socialLinkedin: (map.socialLinkedin as string) || DEFAULTS.socialLinkedin,
      socialInstagram: (map.socialInstagram as string) || DEFAULTS.socialInstagram,
      socialFacebook: (map.socialFacebook as string) || DEFAULTS.socialFacebook,
      socialYoutube: (map.socialYoutube as string) || DEFAULTS.socialYoutube,
      // Only a real channel link counts; anything else keeps the prompts hidden.
      socialWhatsappChannel: isWhatsappChannelUrl(map.socialWhatsappChannel) ? String(map.socialWhatsappChannel).trim() : '',
    };
  } catch {
    return null;
  }
}

// These settings are read on every page that is built for one request (the portals, searches). They change a few
// times a year, so each server keeps them for a minute instead of asking the database every time. An admin's
// change shows within a few seconds (lib/settings-fresh.ts). If the database can't be read, the last good values are used.
const KEEP_MS = process.env.NODE_ENV === 'test' ? 0 : 60_000;
let kept: { at: number; mark: string; value: SeoConfig } | null = null;

export const getSeoConfig = cache(async (): Promise<SeoConfig> => {
  // A save in the admin changes the mark, so the kept values are dropped without waiting for the minute.
  const mark = KEEP_MS ? await settingsMark() : '';
  if (kept && kept.mark === mark && Date.now() - kept.at < KEEP_MS) return kept.value;
  const value = await readSeoConfig();
  if (value) { kept = { at: Date.now(), mark, value }; return value; }
  return kept?.value ?? { ...DEFAULTS };
});
