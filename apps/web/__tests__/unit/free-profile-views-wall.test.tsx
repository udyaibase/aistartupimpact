// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const state = vi.hoisted(() => ({ path: '/tools/a', user: null as null | { id: string } }));
vi.mock('next/navigation', () => ({ usePathname: () => state.path, useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ children, ...p }: any) => <a {...p}>{children}</a> }));
vi.mock('@/components/UserProvider', () => ({ useUser: () => ({ user: state.user, loading: false, likelySignedIn: state.user ? true : false }) }));
vi.mock('@/components/auth/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/Logo', () => ({ default: () => null }));
import BrowseSignupPrompt from '@/components/auth/BrowseSignupPrompt';

const box = document.createElement('div'); document.body.append(box);
const visit = async (path: string, kind: any = 'tool') => {
  state.path = path;
  const root = createRoot(box);
  await act(async () => { root.render(<BrowseSignupPrompt kind={kind} />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  const walled = !!document.getElementById('browse-wall-title');
  const title = document.getElementById('browse-wall-title')?.textContent;
  await act(async () => root.unmount());
  return { walled, title };
};

beforeEach(() => {
  localStorage.clear(); state.user = null;
  // Not signed in to the hiring or events portal either.
  vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ authenticated: false }) })));
});
afterEach(() => vi.unstubAllGlobals());

describe('the sign-in card on profile pages', () => {
  it('lets a signed-out visitor open three pages, then asks on the fourth', async () => {
    expect((await visit('/tools/a')).walled).toBe(false);
    expect((await visit('/startups/b', 'startup')).walled).toBe(false);
    expect((await visit('/events/c', 'event')).walled).toBe(false);
    const fourth = await visit('/jobs/d', 'job');
    expect(fourth).toEqual({ walled: true, title: 'Sign up to view unlimited AI jobs' });
    // Back to one already seen: still open.
    expect((await visit('/startups/b', 'startup')).walled).toBe(false);
  });

  it('never asks a signed-in member, and does not count their views', async () => {
    state.user = { id: 'u1' };
    for (const p of ['/tools/1', '/tools/2', '/tools/3', '/tools/4', '/tools/5']) expect((await visit(p)).walled).toBe(false);
    expect(localStorage.getItem('ub:free-views')).toBeNull();
  });

  it('never asks someone signed in to the hiring portal', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => ({ json: async () => ({ authenticated: url.includes('/api/employer/') }) })));
    for (const p of ['/tools/1', '/tools/2', '/tools/3', '/tools/4']) expect((await visit(p)).walled).toBe(false);
  });
});
