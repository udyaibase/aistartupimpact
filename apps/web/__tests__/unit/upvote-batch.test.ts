import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextRequest } from 'next/server';

const db = vi.hoisted(() => ({ calls: [] as string[], user: null as { userId: string } | null }));
vi.mock('@/lib/user-session', () => ({ verifyUserToken: async () => db.user }));
vi.mock('@/lib/db', () => ({
  sql: async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const text = strings.join('?');
    db.calls.push(text);
    if (text.includes('FROM "AiTool"')) return (values[0] as string[]).filter((s) => s !== 'gone').map((s) => ({ id: `id-${s}`, slug: s, upvoteCount: s.length }));
    if (text.includes('FROM "ToolUpvote"')) return [{ toolId: 'id-alpha' }];
    return [];
  },
}));

import { GET, UPVOTES_MAX_SLUGS } from '@/app/api/tools/upvotes/route';
import { loadUpvoteState } from '@/lib/tools/upvote-batch';

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');
const ask = async (slugs: string) => (await GET(new NextRequest(`http://localhost/api/tools/upvotes?slugs=${slugs}`))).json();

beforeEach(() => { db.calls = []; db.user = null; });

describe('upvote state for a page of tools', () => {
  it('answers for many tools with one read, and a second only for a signed-in person', async () => {
    expect(await ask('alpha,beta,gone')).toEqual({ alpha: { count: 5, upvoted: false }, beta: { count: 4, upvoted: false } });
    expect(db.calls).toHaveLength(1);
    db.calls = []; db.user = { userId: 'u1' };
    expect(await ask('alpha,beta')).toEqual({ alpha: { count: 5, upvoted: true }, beta: { count: 4, upvoted: false } });
    expect(db.calls).toHaveLength(2);
  });

  it('takes only plain slugs, and no more than a page of them', async () => {
    expect(await ask("alpha,bad%20slug,x'%3B--,alpha")).toEqual({ alpha: { count: 5, upvoted: false } });
    const many = Array.from({ length: 300 }, (_, i) => `t${i}`).join(',');
    expect(Object.keys(await ask(many))).toHaveLength(UPVOTES_MAX_SLUGS);
    expect(await ask('')).toEqual({});
  });

  it('the answer is never stored by a shared cache, because it is about one person', async () => {
    const res = await GET(new NextRequest('http://localhost/api/tools/upvotes?slugs=alpha'));
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
  });
});

describe('the buttons on a page share one request', () => {
  const fetched: string[] = [];
  beforeEach(() => {
    fetched.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      fetched.push(url);
      const slugs = new URL(url, 'http://x').searchParams.get('slugs')!.split(',');
      return { ok: true, json: async () => Object.fromEntries(slugs.filter((s) => s !== 'missing').map((s) => [s, { count: 7, upvoted: s === 'tool-3' }])) };
    }));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('24 cards appearing together make one request, and each gets its own answer', async () => {
    const all = Promise.all(Array.from({ length: 24 }, (_, i) => loadUpvoteState(`tool-${i}`)));
    await vi.advanceTimersByTimeAsync(50);
    const states = await all;
    expect(fetched).toHaveLength(1);
    expect(states[3]).toEqual({ count: 7, upvoted: true });
    expect(states[4]).toEqual({ count: 7, upvoted: false });
  });

  it('the same tool shown twice is asked about once; a tool the server does not know gives nothing', async () => {
    const all = Promise.all([loadUpvoteState('tool-1'), loadUpvoteState('tool-1'), loadUpvoteState('missing')]);
    await vi.advanceTimersByTimeAsync(50);
    const [a, b, c] = await all;
    expect(fetched).toHaveLength(1);
    expect(fetched[0]).toContain('slugs=tool-1,missing');
    expect(a).toEqual(b);
    expect(c).toBeNull();
  });

  it('a very long page is split into a few requests, and a failed request leaves the buttons as they were', async () => {
    const all = Promise.all(Array.from({ length: 130 }, (_, i) => loadUpvoteState(`t-${i}`)));
    await vi.advanceTimersByTimeAsync(50);
    await all;
    expect(fetched).toHaveLength(3);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const one = loadUpvoteState('tool-9');
    await vi.advanceTimersByTimeAsync(50);
    expect(await one).toBeNull();
  });

  it('a visitor who is not signed in asks nothing', () => {
    const button = src('components/tools/UpvoteButton.tsx');
    expect(button).toContain('if (!userId) { setUpvoted(false); return; }');
    expect(button).toContain('loadUpvoteState(toolSlug)');
    expect(button).not.toContain('fetch(`/api/tools/${toolSlug}/upvote`)\n      .then(res => res.json())');
  });
});
