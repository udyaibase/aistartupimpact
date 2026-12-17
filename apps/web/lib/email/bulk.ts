import { createHash, randomUUID } from 'crypto';
import { prisma } from '@udyaibase/database';

/**
 * Small tools shared by the scheduled email jobs (weekly digests, alerts, announcements), so each job can:
 * - stop cleanly before the server's time limit instead of being cut off mid-way;
 * - do a few things at once instead of one by one;
 * - remember where it stopped, so the next run carries on from there and nobody is skipped.
 */

/** Time a job may spend before it stops and leaves the rest to the next run (the routes allow 300 seconds). */
export const JOB_BUDGET_MS = 240_000;

/** Returns a check that turns true once `ms` have passed. */
export function deadlineIn(ms: number): () => boolean {
  const end = Date.now() + ms;
  return () => Date.now() >= end;
}

/** Runs `fn` over `items`, `size` at a time, keeping the order of the results. */
export async function inGroups<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

/** A short, stable name for one batch of recipients: the same people give the same key. */
export const batchKey = (prefix: string, ids: string[]) => `${prefix}:${createHash('sha256').update(ids.join('\n')).digest('hex').slice(0, 24)}`;

const stateKey = (job: string) => `job-state:${job}`;

/** Where a job stopped last time, or null. Never throws: a job without its note simply starts from the beginning. */
export async function readJobState<T>(job: string): Promise<T | null> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key: stateKey(job) }, select: { value: true } });
    return (row?.value as T | undefined) ?? null;
  } catch {
    return null;
  }
}

/** Save where a job stopped. Only ids and dates go in here, never an email address. Never throws. */
export async function writeJobState(job: string, value: unknown): Promise<void> {
  try {
    const now = new Date();
    await prisma.siteSetting.upsert({
      where: { key: stateKey(job) },
      create: { id: randomUUID(), key: stateKey(job), value: value as object, updatedAt: now },
      update: { value: value as object, updatedAt: now },
    });
  } catch (err) {
    console.error('[job-state]', job, err instanceof Error ? err.message : 'unknown error');
  }
}
