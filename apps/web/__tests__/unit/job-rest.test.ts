import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const store = new Map<string, number>();
const failing = { on: false };
vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(k: string) { if (failing.on) throw new Error('down'); return store.get(k) ?? null; }
    async set(k: string, v: number) { if (failing.on) throw new Error('down'); store.set(k, v); return 'OK'; }
    async del(...ks: string[]) { if (failing.on) throw new Error('down'); ks.forEach((k) => store.delete(k)); return ks.length; }
  },
}));

process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test';

import { jobResting, restEnd, restJob, wakeJobs } from '@/lib/ops/job-rest';

const at = (s: string) => new Date(`2026-12-15T${s}Z`);

describe('scheduled jobs rest while nothing is due', () => {
  beforeEach(() => { store.clear(); failing.on = false; });

  it('a rest never lasts past the next half hour', () => {
    expect(restEnd(at('10:02:00'), null)).toEqual(at('10:30:00'));
    expect(restEnd(at('10:31:00'), at('18:00:00'))).toEqual(at('11:00:00'));
  });

  it('a rest ends when the next item is due, if that is sooner', () => {
    expect(restEnd(at('10:02:00'), at('10:12:00'))).toEqual(at('10:12:00'));
  });

  it('rests until the end time, then runs again', async () => {
    const end = await restJob('publish-scheduled', null, at('10:02:00'));
    expect(end).toEqual(at('10:30:00'));
    expect(await jobResting('publish-scheduled', at('10:20:00'))).toBe(true);
    expect(await jobResting('publish-scheduled', at('10:30:00'))).toBe(false);
    expect(await jobResting('fast-approval', at('10:20:00'))).toBe(false); // each job has its own note
  });

  it('does not rest for a few minutes only, or when something is already due', async () => {
    expect(await restJob('fast-approval', at('10:05:00'), at('10:02:00'))).toBeNull();
    expect(await restJob('fast-approval', at('09:00:00'), at('10:02:00'))).toBeNull();
    expect(await restJob('fast-approval', null, at('10:27:00'))).toBeNull();
    expect(await jobResting('fast-approval', at('10:03:00'))).toBe(false);
  });

  it('new work wakes the job', async () => {
    await restJob('event-follow-ups', null, at('10:02:00'));
    await wakeJobs('event-follow-ups');
    expect(await jobResting('event-follow-ups', at('10:05:00'))).toBe(false);
  });

  it('a Redis failure means "run", never "skip"', async () => {
    await restJob('publish-scheduled', null, at('10:02:00'));
    failing.on = true;
    expect(await jobResting('publish-scheduled', at('10:05:00'))).toBe(false);
    expect(await restJob('publish-scheduled', null, at('10:02:00'))).toBeNull();
    await expect(wakeJobs('publish-scheduled')).resolves.toBeUndefined();
  });

  it('the admin deletes the same keys the website writes', async () => {
    await restJob('publish-scheduled', null, at('10:02:00'));
    const admin = readFileSync(join(process.cwd(), '../admin/lib/cache-invalidate.ts'), 'utf8');
    expect(admin).toContain('`job-rest:${job}`');
    // Same version prefix on both sides, or the admin's delete would miss.
    const web = readFileSync(join(process.cwd(), 'lib/ops/job-rest.ts'), 'utf8');
    const version = /const CACHE_VERSION = .*;/;
    expect(web.match(version)?.[0]).toBe(admin.match(version)?.[0]);
    expect([...store.keys()][0]).toMatch(/^c1.*:job-rest:publish-scheduled$/);
  });

  it('the places that create work wake the job', () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
    expect(read('lib/startups/ai-check.ts').match(/wakeJobs\('fast-approval'\)/g)).toHaveLength(2);
    expect(read('app/api/organizer/events/[eventId]/after-event/route.ts')).toContain("wakeJobs('event-follow-ups')");
    expect(read('../admin/app/(dashboard)/articles/actions.ts').match(/wakeWebJobs\('publish-scheduled'\)/g)).toHaveLength(2);
    expect(read('../admin/lib/startup-ai-check.ts').match(/wakeWebJobs\('fast-approval'\)/g)).toHaveLength(2);
  });

  it('a resting call does not reach the database or the job log', () => {
    for (const job of ['publish-scheduled', 'fast-approval', 'event-follow-ups']) {
      const src = readFileSync(join(process.cwd(), `app/api/admin/${job}/route.ts`), 'utf8');
      expect(src.indexOf('Unauthorized')).toBeLessThan(src.indexOf('jobResting('));
      expect(src.indexOf('jobResting(')).toBeLessThan(src.indexOf('trackCronRoute('));
    }
  });
});
