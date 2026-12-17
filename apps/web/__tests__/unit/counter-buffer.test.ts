import { describe, it, expect, vi, beforeEach } from 'vitest';

/** A tiny in-memory Redis with just the calls the buffer uses. */
const store = vi.hoisted(() => ({ hashes: new Map<string, Map<string, number>>(), lists: new Map<string, string[]>() }));
const db = vi.hoisted(() => ({ $executeRaw: vi.fn(async (..._a: any[]) => 1), pageView: { createMany: vi.fn(async (..._a: any[]) => ({ count: 0 })) } }));

vi.mock('@upstash/redis', () => ({
  Redis: class {
    pipeline() {
      const ops: (() => void)[] = [];
      const p = { hincrby: (k: string, f: string, n: number) => { ops.push(() => { const h = store.hashes.get(k) ?? new Map(); h.set(f, (h.get(f) ?? 0) + n); store.hashes.set(k, h); }); return p; }, exec: async () => { ops.forEach((o) => o()); return []; } };
      return p;
    }
    async exists(k: string) { return store.hashes.has(k) ? 1 : 0; }
    async rename(a: string, b: string) { const h = store.hashes.get(a); if (!h) throw new Error('ERR no such key'); store.hashes.set(b, h); store.hashes.delete(a); return 'OK'; }
    async hgetall(k: string) { const h = store.hashes.get(k); return h ? Object.fromEntries(h) : null; }
    async hdel(k: string, ...f: string[]) { const h = store.hashes.get(k); f.forEach((x) => h?.delete(x)); return f.length; }
    async del(k: string) { store.hashes.delete(k); return 1; }
    async rpush(k: string, v: string) { const l = store.lists.get(k) ?? []; l.push(v); store.lists.set(k, l); return l.length; }
    async lrange(k: string, a: number, b: number) { return (store.lists.get(k) ?? []).slice(a, b + 1); }
    async ltrim(k: string, a: number) { store.lists.set(k, (store.lists.get(k) ?? []).slice(a)); return 'OK'; }
  },
}));
vi.mock('@udyaibase/database', () => ({ prisma: db }));
process.env.UPSTASH_REDIS_REST_URL = 'https://redis.test';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';

import { bumpCounters, dailyField, flushCounters, groupCounters, jobField, queuePageView, safeId } from '@/lib/counters/buffer';

beforeEach(() => { store.hashes.clear(); store.lists.clear(); vi.clearAllMocks(); db.$executeRaw.mockResolvedValue(1); });

const pv = (i: number) => ({ id: `pv_${i}`, pathname: '/jobs', referrer: null, source: 'DIRECT', device: 'MOBILE', browser: 'Chrome', os: 'Android', sessionHash: 's', ipHash: 'i', createdAt: '2026-12-15T06:00:00.000Z' });

describe('counting views in Redis', () => {
  it('a thousand views of one job become one row to save, not a thousand writes', async () => {
    for (let i = 0; i < 1000; i++) await bumpCounters([jobField('job1', 'viewsCount'), dailyField('JOB', 'job1', '2026-12-15', 'views'), dailyField('JOB', 'job1', '2026-12-15', 'searchViews')]);
    expect(db.$executeRaw).not.toHaveBeenCalled();
    const r = await flushCounters();
    expect(r).toMatchObject({ dailyRows: 1, jobs: 1 });
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    // The totals passed to the database.
    const daily = db.$executeRaw.mock.calls[0]!;
    expect(daily).toContainEqual([1000]);
    expect(daily).toContainEqual(['job1']);
  });

  it('once saved, the counters are gone, so nothing is counted twice', async () => {
    await bumpCounters([dailyField('TOOL', 't1', '2026-12-15', 'views')]);
    await flushCounters();
    expect((await flushCounters()).counters).toBe(0);
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('if saving fails the counts stay, new views keep counting, and the next run saves both', async () => {
    await bumpCounters([dailyField('TOOL', 't1', '2026-12-15', 'views')]);
    db.$executeRaw.mockRejectedValueOnce(new Error('database is down'));
    await expect(flushCounters()).rejects.toThrow('database is down');
    await bumpCounters([dailyField('TOOL', 't1', '2026-12-15', 'views')]);
    // First the set that failed, then (on the following run) the new one.
    expect(await flushCounters()).toMatchObject({ dailyRows: 1 });
    expect(await flushCounters()).toMatchObject({ dailyRows: 1 });
    expect((await flushCounters()).counters).toBe(0);
  });

  it('only plain ids are used in a counter name, and odd names are ignored when saving', () => {
    expect(safeId('cmabc123_x-9')).toBe(true);
    expect(safeId('a|b')).toBe(false);
    expect(safeId("x'; DROP TABLE")).toBe(false);
    expect(safeId('')).toBe(false);
    expect(safeId(42)).toBe(false);
    const g = groupCounters({ 'd|JOB|j1|2026-12-15|views': 3, 'd|JOB|j1|2026-12-15|clicks': '2', 'j|j1|viewsCount': 3, 'd|JOB|j1|not-a-date|views': 9, 'j|j1|salary': 5, junk: 1, 'j|j2|viewsCount': -4 });
    expect(g.daily).toHaveLength(1);
    expect(g.daily[0]).toMatchObject({ entityType: 'JOB', entityId: 'j1', views: 3, clicks: 2 });
    expect(g.jobs).toEqual([expect.objectContaining({ id: 'j1', viewsCount: 3, clicksCount: 0 })]);
  });

  it('page views are saved in batches, oldest first, and removed from the queue after', async () => {
    for (let i = 0; i < 2500; i++) await queuePageView(pv(i));
    const r = await flushCounters();
    expect(r.pageViews).toBe(2500);
    expect(db.pageView.createMany.mock.calls.map((c) => c[0].data.length)).toEqual([1000, 1000, 500]);
    expect(db.pageView.createMany.mock.calls[0]![0]).toMatchObject({ skipDuplicates: true });
    expect(db.pageView.createMany.mock.calls[0]![0].data[0]).toMatchObject({ id: 'pv_0', userAgent: null, createdAt: new Date('2026-12-15T06:00:00.000Z') });
    expect((await flushCounters()).pageViews).toBe(0);
  });
});
