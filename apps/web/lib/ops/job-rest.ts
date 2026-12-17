import { Redis } from '@upstash/redis';

/**
 * Lets a frequent scheduled job skip the database while nothing is due.
 *
 * After a run that found nothing to do, the job writes "nothing is due before <time>" to Redis. Until then each
 * scheduled call reads only that note and returns, so on a quiet night the database is not woken every few minutes.
 *
 * Two safety rules keep this from delaying real work:
 *   - a rest never lasts past the next :00 or :30 on the clock, so the worst delay for something this file was not
 *     told about is 30 minutes (and all resting jobs wake together, in one short burst);
 *   - code that creates work calls wakeJobs() (the admin deletes the same keys, see wakeWebJobs in its
 *     cache-invalidate.ts), so the next scheduled call runs in full.
 * Without Redis, or if Redis fails, nothing rests: every call runs as before.
 */

export type RestingJob = 'publish-scheduled' | 'fast-approval' | 'event-follow-ups';

// Must match CACHE_VERSION in lib/cache.ts and apps/admin/lib/cache-invalidate.ts (the admin deletes these keys).
const CACHE_VERSION = process.env.VERCEL_ENV === 'production' ? 'c1' : `c1-${process.env.VERCEL_ENV || 'local'}`;
const key = (job: RestingJob) => `${CACHE_VERSION}:job-rest:${job}`;

const HALF_HOUR = 30 * 60_000;
/** A rest shorter than this saves nothing: the database stays awake about five minutes after its last query. */
const MIN_REST_MS = 6 * 60_000;

let redis: Redis | null = null;
function client(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis = new Redis({ url, token });
  return redis;
}

/** Redis must never hold up the caller (a founder's save, a scheduled job): give up after two seconds. */
const REDIS_WAIT_MS = 2_000;
function soon<T>(work: Promise<T>): Promise<T> {
  return Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('redis slow')), REDIS_WAIT_MS))]);
}

/** The time a rest starting now must end by: the earlier of the next due time and the next :00 or :30. */
export function restEnd(now: Date, nextDue: Date | null): Date {
  const boundary = (Math.floor(now.getTime() / HALF_HOUR) + 1) * HALF_HOUR;
  const due = nextDue ? nextDue.getTime() : Infinity;
  return new Date(Math.min(boundary, due));
}

/** True while the job said nothing is due. Any doubt (no Redis, an error, a bad value) means "run". */
export async function jobResting(job: RestingJob, now = new Date()): Promise<boolean> {
  const c = client();
  if (!c) return false;
  try {
    const until = Number(await soon(c.get(key(job))));
    return Number.isFinite(until) && until > now.getTime();
  } catch {
    return false;
  }
}

/** Call after a run that found nothing to do. nextDue = when the earliest known item comes due (null = none known). */
export async function restJob(job: RestingJob, nextDue: Date | null, now = new Date()): Promise<Date | null> {
  const c = client();
  if (!c) return null;
  const end = restEnd(now, nextDue);
  const ms = end.getTime() - now.getTime();
  if (ms < MIN_REST_MS) return null;
  try {
    await soon(c.set(key(job), end.getTime(), { px: ms }));
    return end;
  } catch {
    return null;
  }
}

/** Call when work was created for these jobs, so the next scheduled call runs in full. Never throws. */
export async function wakeJobs(...jobs: RestingJob[]): Promise<void> {
  const c = client();
  if (!c || !jobs.length) return;
  try {
    await soon(c.del(...jobs.map(key)));
  } catch {
    // The rest ends by itself at the next half hour.
  }
}
