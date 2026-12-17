import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const store = new Map<string, string>();
const calls = { get: 0 };
const failing = { on: false };
vi.mock('@upstash/redis', () => ({
  Redis: class {
    async get(k: string) { calls.get++; if (failing.on) throw new Error('down'); return store.get(k) ?? null; }
    async set(k: string, v: string) { if (failing.on) throw new Error('down'); store.set(k, v); return 'OK'; }
  },
}));
process.env.UPSTASH_REDIS_REST_URL = 'https://example.invalid';
process.env.UPSTASH_REDIS_REST_TOKEN = 'test';

import { markSettingsChanged, resetSettingsMark, settingsMark } from '@/lib/settings-fresh';

describe('settings changes reach every server quickly', () => {
  beforeEach(() => { store.clear(); calls.get = 0; failing.on = false; resetSettingsMark(); });

  it('the mark is looked up at most once every few seconds', async () => {
    await settingsMark(10_000);
    await settingsMark(11_000);
    await settingsMark(12_500);
    expect(calls.get).toBe(1);
    await settingsMark(13_100);
    expect(calls.get).toBe(2);
  });

  it('a save changes the mark here at once, and on another server at its next look', async () => {
    const before = await settingsMark(10_000);
    await markSettingsChanged(11_000);
    expect(await settingsMark(11_001)).not.toBe(before);
    resetSettingsMark(); // another server
    expect(await settingsMark(20_000)).toBe('11000');
  });

  it('a Redis failure keeps the last mark and never throws', async () => {
    await markSettingsChanged(11_000);
    failing.on = true;
    expect(await settingsMark(60_000)).toBe('11000');
    await expect(markSettingsChanged(61_000)).resolves.toBeUndefined();
  });

  it('is wired in: both settings readers compare the mark, and the admin refresh sets it', () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
    for (const f of ['lib/seo-config.ts', 'lib/brand.ts']) expect(read(f), f).toContain('kept.mark === mark');
    const hook = read('app/api/webhooks/revalidate/route.ts');
    expect(hook.indexOf('markSettingsChanged()')).toBeGreaterThan(0);
    expect(hook.indexOf('markSettingsChanged()')).toBeLessThan(hook.indexOf('refreshSections(sections)'));
    expect(hook).toContain("wakeJobs('event-follow-ups')");
  });
});
