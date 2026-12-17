import { Redis } from '@upstash/redis';

/**
 * One publish at a time per workspace. The plan's limit on open jobs is "count, then open": two jobs published at
 * the same moment both counted the old number and both went live. Holding this for the few seconds a publish takes
 * makes the second one wait its turn. Without Redis (local development) there is nothing to hold and it is skipped.
 */
let client: Redis | null | undefined;
function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  client = url && token ? new Redis({ url, token }) : null;
  return client;
}

const key = (employerId: string) => `publish-lock:${employerId}`;

/** True when this request may publish now; false when another publish for the same workspace is in progress. */
export async function takePublishLock(employerId: string): Promise<boolean> {
  const r = redis();
  if (!r) return true;
  try {
    return (await r.set(key(employerId), '1', { nx: true, ex: 20 })) === 'OK';
  } catch {
    return true; // a Redis outage must not stop anyone publishing; the limit is still checked
  }
}

export async function releasePublishLock(employerId: string): Promise<void> {
  try { await redis()?.del(key(employerId)); } catch { /* it expires by itself */ }
}
