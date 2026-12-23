import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { FREE_VIEWS, freeViewAllowed } from '@/components/auth/BrowseSignupPrompt';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const DAY = 86_400_000;

describe('free profile views before the sign-in card', () => {
  it('opens the first three different pages, any kind, and closes the fourth', () => {
    const s = memory();
    expect(FREE_VIEWS).toBe(3);
    expect(['/tools/a', '/startups/b', '/jobs/c'].map((p) => freeViewAllowed(p, s, 0))).toEqual([true, true, true]);
    expect(freeViewAllowed('/events/d', s, 0)).toBe(false);
    expect(freeViewAllowed('/tools/e', s, 0)).toBe(false);
  });

  it('a page already seen stays open, and a refused one is not counted', () => {
    const s = memory();
    for (const p of ['/tools/a', '/tools/b', '/tools/c', '/tools/d']) freeViewAllowed(p, s, 0);
    expect(freeViewAllowed('/tools/b', s, 1)).toBe(true);
    expect(JSON.parse(s.getItem('ub:free-views')!).map((v: any) => v.p)).toEqual(['/tools/a', '/tools/b', '/tools/c']);
  });

  it('starts again after 30 days', () => {
    const s = memory();
    for (const p of ['/a', '/b', '/c']) freeViewAllowed(p, s, 0);
    expect(freeViewAllowed('/d', s, 29 * DAY)).toBe(false);
    expect(freeViewAllowed('/d', s, 31 * DAY)).toBe(true);
  });

  it('never locks anyone out when the browser keeps nothing, or keeps something odd', () => {
    expect(freeViewAllowed('/x', null)).toBe(true);
    const broken = { getItem: () => '{not json', setItem: () => {} };
    expect(freeViewAllowed('/x', broken)).toBe(true);
    const odd = { getItem: () => JSON.stringify([{ p: 1 }, null, 'x']), setItem: () => {} };
    expect(freeViewAllowed('/x', odd)).toBe(true);
  });

  it('is on tool, startup, founder, job and event pages', () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
    for (const [page, kind] of [['app/(public)/tools/[slug]/page.tsx', 'tool'], ['app/(public)/startups/[slug]/page.tsx', 'startup'], ['app/(public)/founders/[handle]/page.tsx', 'founder'], ['app/(public)/jobs/[slug]/page.tsx', 'job'], ['app/(public)/events/[slug]/page.tsx', 'event']])
      expect(read(page), page).toContain(`<BrowseSignupPrompt kind="${kind}" />`);
  });
});
