/**
 * Industry-grade caching layer — Upstash Redis
 * 
 * Architecture:
 * - Stale-while-revalidate (SWR) with distributed lock
 * - TTL jitter (±15%) to prevent synchronized expiration
 * - Compression for payloads > 50KB
 * - Graceful fallthrough on Redis failure
 * - Fixed cache version shared with the admin app (survives deploys; bump by hand on shape changes)
 * - Metrics tracking (hit/miss/stale/error counters)
 * - No wildcard invalidation — explicit key lists
 * - PostgreSQL remains source of truth (Redis is acceleration layer only)
 */

import { Redis } from '@upstash/redis';
import { after } from 'next/server';

// ─── Configuration ───────────────────────────────────────────────────────────

let redis: Redis | null = null;

function getRedis(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  // Upstash defaults every call to fetch(cache: 'no-store'), which makes Next.js render any page that reads
  // this cache on every request (its `revalidate` is ignored). 'default' keeps pages cacheable; Upstash calls
  // are POSTs, which Next never stores in its own fetch cache, so values still come fresh from Redis.
  redis = new Redis({ url, token, cache: 'default' });
  return redis;
}

// Fixed so the cache survives deploys and admin (apps/admin/lib/cache-invalidate.ts) deletes the same keys.
// Bump in BOTH files only when the shape of cached data changes. Local and preview builds share this Redis
// but read other databases, so they get their own prefix and can never overwrite production's entries.
const CACHE_VERSION = process.env.VERCEL_ENV === 'production' ? 'c1' : `c1-${process.env.VERCEL_ENV || 'local'}`;

// ─── Types ───────────────────────────────────────────────────────────────────

interface CacheOptions {
  /** Primary TTL in seconds */
  ttl: number;
  /** Extra seconds to serve stale while revalidating */
  staleTtl?: number;
  /** Compress payload (auto-enabled for > 50KB, set true to force) */
  compress?: boolean;
  /** Track metrics for this key */
  metrics?: boolean;
}

interface CacheEntry {
  d: string;  // data (JSON stringified, possibly compressed)
  t: number;  // timestamp
  c?: boolean; // compressed flag
}

// ─── Core Cache Function ─────────────────────────────────────────────────────

export async function cached<T>(
  key: string,
  options: CacheOptions,
  fetcher: () => Promise<T>
): Promise<T> {
  const client = getRedis();
  if (!client) return fetcher();

  const fullKey = `${CACHE_VERSION}:${key}`;
  const lockKey = `lk:${fullKey}`;
  let ranFetcher = false;

  try {
    // 1. Try cache hit
    const raw = await client.get<CacheEntry>(fullKey);

    if (raw && raw.t && raw.d) {
      const ageSeconds = (Date.now() - raw.t) / 1000;
      const data = await deserialize<T>(raw);

      // Fresh hit
      if (ageSeconds < options.ttl) {
        trackMetric(client, key, 'hit');
        return data;
      }

      // Stale — serve it now and rebuild after the response (one process only)
      if (options.staleTtl && ageSeconds < options.ttl + options.staleTtl) {
        trackMetric(client, key, 'stale');
        refreshInBackground(client, key, fullKey, lockKey, fetcher, options);
        return data;
      }
    }

    // 2. Cache miss — rebuild with lock
    const locked = await client.set(lockKey, '1', { nx: true, ex: 30 });
    if (!locked && raw?.d) {
      trackMetric(client, key, 'stale');
      return await deserialize<T>(raw); // Serve stale while locked
    }
    if (!locked) {
      // Nothing cached and another request is already building it. Wait a moment for that result instead of
      // running the same query again: on a busy page this is what stops hundreds of identical queries at once.
      for (let i = 0; i < WAIT_FOR_BUILD_TRIES; i++) {
        await new Promise((r) => setTimeout(r, WAIT_FOR_BUILD_MS));
        const built = await client.get<CacheEntry>(fullKey);
        if (built?.t && built.d) {
          trackMetric(client, key, 'hit');
          return await deserialize<T>(built);
        }
      }
      // Still not there (a slow query, or the builder failed): answer this request ourselves, without storing.
      trackMetric(client, key, 'miss');
      ranFetcher = true;
      return await fetcher();
    }

    try {
      ranFetcher = true;
      const data = await fetcher();
      await storeWithJitter(client, fullKey, data, options).catch(() => {});
      trackMetric(client, key, 'miss');
      return data;
    } finally {
      // Only the request that took the lock gives it back.
      await client.del(lockKey).catch(() => {});
    }

  } catch (error) {
    // The query itself failed: say so. Running it a second time would only double the load on a struggling database.
    if (ranFetcher) throw error;
    // Graceful fallthrough — Redis failure never breaks the app
    trackMetric(null, key, 'error');
    console.error(`[cache] ERROR ${key}: ${(error as Error).message?.slice(0, 80)}`);
    return fetcher();
  }
}

/** How long a request waits for another request's rebuild of the same key before doing the work itself. */
const WAIT_FOR_BUILD_MS = 150;
const WAIT_FOR_BUILD_TRIES = 6;

// ─── Helpers ─────────────────────────────────────────────────────────────────

let warnedNoAfter = false;

/** Rebuild a stale entry without making the visitor wait: after the response, or in the background outside a request. */
function refreshInBackground<T>(client: Redis, key: string, fullKey: string, lockKey: string, fetcher: () => Promise<T>, options: CacheOptions): void {
  const rebuild = async () => {
    const locked = await client.set(lockKey, '1', { nx: true, ex: 30 });
    if (!locked) return; // another process is rebuilding
    try {
      await storeWithJitter(client, fullKey, await fetcher(), options);
    } finally {
      await client.del(lockKey).catch(() => {});
    }
  };
  const run = () => rebuild().catch((err) => console.error('[cache] background rebuild failed %s: %s', String(key).replace(/[\n\r]/g, ''), String((err as Error)?.message ?? '').replace(/[\n\r]/g, '')));
  try {
    after(run);
  } catch {
    // after() only works inside a request (not at build time, in scripts or tests).
    if (!warnedNoAfter) { warnedNoAfter = true; console.warn('[cache] after() unavailable; rebuilding stale entries in the background'); }
    void run();
  }
}

/** Store with TTL jitter (±15%) to prevent synchronized expiration */
async function storeWithJitter<T>(client: Redis, fullKey: string, data: T, options: CacheOptions): Promise<void> {
  const totalTtl = options.ttl + (options.staleTtl || 60);
  const jitter = 0.85 + Math.random() * 0.3; // 0.85 to 1.15
  const finalTtl = Math.round(totalTtl * jitter);

  const entry = await serialize(data, options.compress);

  try {
    await client.set(fullKey, entry, { ex: finalTtl });
  } catch {
    // Single retry after 100ms
    await new Promise(r => setTimeout(r, 100));
    await client.set(fullKey, entry, { ex: finalTtl }).catch(() => {});
  }
}

const COMPRESS_OVER_BYTES = 50 * 1024;

// Web streams + base64, not Node's zlib: this module is also imported by Edge routes.
async function gzipToBase64(text: string): Promise<string> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function gunzipFromBase64(b64: string): Promise<string> {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Serialize data — gzip (stored as base64) if > 50KB or forced */
async function serialize<T>(data: T, forceCompress?: boolean): Promise<CacheEntry> {
  const json = JSON.stringify(data);
  if (forceCompress || json.length > COMPRESS_OVER_BYTES) {
    return { d: await gzipToBase64(json), t: Date.now(), c: true };
  }
  return { d: json, t: Date.now(), c: false };
}

/** Deserialize cached entry (entries written before compression existed have no `c` flag) */
async function deserialize<T>(entry: CacheEntry): Promise<T> {
  const json = entry.c ? await gunzipFromBase64(entry.d) : entry.d;
  return JSON.parse(json) as T;
}

const METRIC_SAMPLE = 10;

/** Track metric (fire-and-forget, never blocks) */
function trackMetric(client: Redis | null, key: string, type: 'hit' | 'miss' | 'stale' | 'error'): void {
  if (!client) return;
  const prefix = key.split(':')[0] || key;
  // One read in ten is counted, as ten: the totals stay right on average, and nine of ten cache reads no longer
  // cost a second call to Redis. Errors are rare and always counted.
  if (type === 'error') { client.hincrby('cache:metrics', `${type}:${prefix}`, 1).catch(() => {}); return; }
  if (Math.random() < 1 / METRIC_SAMPLE) client.hincrby('cache:metrics', `${type}:${prefix}`, METRIC_SAMPLE).catch(() => {});
}

// ─── Invalidation ────────────────────────────────────────────────────────────

/** Delete specific cache keys (no wildcards — explicit list) */
export async function invalidateCache(...keys: string[]): Promise<void> {
  const client = getRedis();
  if (!client || keys.length === 0) return;
  try {
    const fullKeys = keys.map(k => `${CACHE_VERSION}:${k}`);
    await client.del(...fullKeys);
  } catch {}
}

/** Write-through: store new data immediately (faster than invalidate+rebuild) */
export async function writeThrough<T>(key: string, data: T, ttlSeconds: number): Promise<void> {
  const client = getRedis();
  if (!client) return;
  try {
    const entry = await serialize(data);
    const jitter = 0.85 + Math.random() * 0.3;
    await client.set(`${CACHE_VERSION}:${key}`, entry, { ex: Math.round((ttlSeconds + 60) * jitter) });
  } catch {}
}

// ─── Cache Key Constants (Namespaced) ────────────────────────────────────────

export const CK = {
  // Static / rarely changing
  TOOL_CATEGORIES: 'tool:categories',
  TAG_GROUPS: 'tool:tag-groups',
  TOOL_TAG_MAP: 'tool:tag-map',

  // Discovery
  TRENDING: 'tool:trending',
  UPVOTED_MONTH: 'tool:upvoted-month',
  RECENT_TOOLS: 'tool:recent',
  EDITORS_PICKS: 'tool:editors-picks',
  FEATURED_TOOLS: 'tool:featured',
  FEATURED_STARTUPS: 'startup:featured',
  RECENT_STARTUPS: 'startup:recent',

  // Homepage
  HOMEPAGE_STATS: 'homepage:stats',
  HERO_ARTICLE: 'homepage:hero',
  LATEST_STORIES: 'homepage:latest-stories',
  FOUNDER_SPOTLIGHTS: 'homepage:founder-spotlights',
  FUNDING_DIGESTS: 'homepage:funding-digests',
  INDIA_AI_ECOSYSTEM: 'homepage:india-ai',
  LIVE_TICKERS: 'homepage:live-tickers',
  ACTIVE_SPONSORS: 'homepage:sponsors',
  HERO_SLOTS: 'homepage:hero-slots',
  PRIORITY_TOOLS: 'homepage:priority-tools',

  // Search
  SEARCH_SUGGESTIONS: 'search:suggestions',

  // Detail pages (parameterized)
  tool: (slug: string) => `tool:detail:${slug}`,
  toolSimilar: (catId: string, slug: string) => `tool:similar:${catId}:${slug}`,
  toolTags: (toolId: string) => `tool:tags:${toolId}`,
  toolProsCons: (toolId: string) => `tool:proscons:${toolId}`,
  toolAlternatives: (toolId: string) => `tool:alts:${toolId}`,
  toolReviewResponses: (toolId: string) => `tool:responses:${toolId}`,
  toolDirectory: (catSlug: string) => `tool:directory:${catSlug || 'all'}`,

  // Opinions
  OPINION_TAGS: 'opinion:tags',
  OPINION_CONTRIBUTORS: 'opinion:contributors',
  opinionLatest: (tagSlug: string, page: number) => `opinion:latest:${tagSlug || 'all'}:p${page}`,
  opinionFeatured: () => 'opinion:featured',
  opinionTrending: () => 'opinion:trending',
  author: (slug: string) => `author:${slug}`,

  // Parameterized (functions)
  toolsPage: (hash: string, page: number) => `tools:${hash}:p${page}`,
  toolsCount: (hash: string) => `tools:${hash}:count`,
  startupsPage: (hash: string, page: number) => `startups:${hash}:p${page}`,
} as const;

/**
 * Build a deterministic hash for filter params (for parameterized cache keys).
 * Only caches COMMON filter combinations — limits cardinality.
 */
/**
 * Cache key for one search: the same filters give the same key, whatever order they came in. Long searches are
 * shortened to a fixed-length code, so a key never grows with what someone typed.
 */
export function searchKey(prefix: string, query: unknown): string {
  const stable = (v: unknown): unknown => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => x != null && x !== '').sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]))
    : v);
  const text = JSON.stringify(stable(query));
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const code = (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36);
  return `${prefix}:${text.length <= 80 ? text : `${text.slice(0, 40)}~${text.length}`}:${code}`;
}

export function buildFilterHash(params: Record<string, string | undefined>): string | null {
  // Only cache common single-dimension filters + sort
  // Skip if more than 2 active filters (rare combo → let it hit DB)
  const active = Object.entries(params).filter(([_, v]) => v && v !== 'all');
  if (active.length > 2) return null; // Don't cache rare combos

  const sorted = active.sort(([a], [b]) => a.localeCompare(b));
  if (sorted.length === 0) return 'default';
  return sorted.map(([k, v]) => `${k}=${v}`).join('&');
}

// ─── Metrics Reader (for admin dashboard) ────────────────────────────────────

export async function getCacheMetrics(): Promise<Record<string, number>> {
  const client = getRedis();
  if (!client) return {};
  try {
    const metrics = await client.hgetall<Record<string, number>>('cache:metrics');
    return metrics || {};
  } catch {
    return {};
  }
}
