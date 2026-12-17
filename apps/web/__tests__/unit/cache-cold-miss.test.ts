import { describe, it, expect, vi, beforeEach } from 'vitest';

const r = vi.hoisted(() => ({ data: new Map<string, unknown>(), getCalls: 0 }));
vi.mock('next/server', () => ({ after: (fn: () => void) => fn() }));
vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(k: string) { r.getCalls++; return r.data.get(k) ?? null; }
    async set(k: string, v: unknown, o?: { nx?: boolean }) { if (o?.nx && r.data.has(k)) return null; r.data.set(k, v); return 'OK'; }
    async del(...k: string[]) { k.forEach((x) => r.data.delete(x)); return 1; }
    hincrby() { return Promise.resolve(1); }
  },
}));
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

import { cached } from '@/lib/cache';

const lockOf = () => [...r.data.keys()].find((k) => k.startsWith('lk:'));
beforeEach(() => { r.data.clear(); r.getCalls = 0; });

describe('an empty cache on a busy page', () => {
  it('many visitors at once run the query once, not once each', async () => {
    const fetcher = vi.fn(async () => { await new Promise((res) => setTimeout(res, 60)); return { n: 1 }; });
    const all = await Promise.all(Array.from({ length: 20 }, () => cached('busy:page', { ttl: 60 }, fetcher)));
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(all.every((x) => x.n === 1)).toBe(true);
  });

  it('a waiting visitor does not remove the lock of the one who is building', async () => {
    let release!: () => void;
    const slow = vi.fn(() => new Promise<string>((res) => { release = () => res('built'); }));
    const first = cached('slow:page', { ttl: 60 }, slow);
    await new Promise((res) => setTimeout(res, 10));
    const lock = lockOf()!;
    // The second visitor gives up waiting and answers for itself; the lock must still be there afterwards.
    const second = await cached('slow:page', { ttl: 60 }, async () => 'own answer');
    expect(second).toBe('own answer');
    expect(r.data.has(lock)).toBe(true);
    release();
    expect(await first).toBe('built');
    expect(r.data.has(lock)).toBe(false);
  }, 10_000);

  it('a query that fails is not run a second time', async () => {
    const failing = vi.fn(async () => { throw new Error('database is down'); });
    await expect(cached('down:page', { ttl: 60 }, failing)).rejects.toThrow('database is down');
    expect(failing).toHaveBeenCalledTimes(1);
    // And the lock is given back, so the next visitor can try.
    expect(lockOf()).toBeUndefined();
  });
});
