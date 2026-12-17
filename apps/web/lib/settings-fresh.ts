import { Redis } from '@upstash/redis';

/**
 * Site settings (SEO, branding) are kept in each server's memory for a minute (lib/seo-config.ts, lib/brand.ts).
 * So that an admin's change does not wait for that minute, every save leaves a "changed at" mark in Redis
 * (markSettingsChanged, called when the admin asks the website to refresh everything). A server compares the mark
 * with the one its kept values were read under, and reads the settings again when it differs.
 *
 * The mark itself is looked up at most once every few seconds per server, so pages do not pay a Redis call each.
 * Without Redis, or if it fails, the mark never changes and the one-minute rule applies as before.
 */

// Must match CACHE_VERSION in lib/cache.ts.
const CACHE_VERSION = process.env.VERCEL_ENV === 'production' ? 'c1' : `c1-${process.env.VERCEL_ENV || 'local'}`;
const KEY = `${CACHE_VERSION}:settings-changed`;
const LOOK_EVERY_MS = 3_000;
const REDIS_WAIT_MS = 1_000;

let redis: Redis | null = null;
function client(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  // cache: 'default' is required. Upstash sends every call as fetch(cache: 'no-store') unless told otherwise, and
  // this mark is read while pages are being built: a no-store fetch inside a cached page makes Next.js throw
  // "Page changed from static to dynamic at runtime", and the visitor gets "This page couldn't load". That is what
  // happened on the first visit to job and company pages (17 December 2026). The calls are POSTs, which Next never
  // stores, so the mark still comes fresh from Redis. Same rule as lib/cache.ts.
  redis = new Redis({ url, token, cache: 'default' });
  return redis;
}
function soon<T>(work: Promise<T>): Promise<T> {
  return Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('redis slow')), REDIS_WAIT_MS))]);
}

let seen = { at: 0, mark: '' };

/** The current "settings changed" mark. Kept values read under another mark are out of date. Never throws. */
export async function settingsMark(now = Date.now()): Promise<string> {
  if (now - seen.at < LOOK_EVERY_MS) return seen.mark;
  const c = client();
  seen = { at: now, mark: seen.mark };
  if (!c) return seen.mark;
  try {
    seen.mark = String((await soon(c.get(KEY))) ?? '');
  } catch {
    // Keep the last mark: the one-minute rule still refreshes the values.
  }
  return seen.mark;
}

/** Settings were saved: every server reads them again within a few seconds (this one at once). Never throws. */
export async function markSettingsChanged(now = Date.now()): Promise<void> {
  const mark = String(now);
  seen = { at: now, mark };
  const c = client();
  if (!c) return;
  try {
    await soon(c.set(KEY, mark));
  } catch {
    // Other servers pick the change up within a minute instead.
  }
}

/** Tests only. */
export function resetSettingsMark(): void { seen = { at: 0, mark: '' }; }
