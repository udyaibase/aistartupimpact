import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
import { showsScrollToTop } from '@/components/ScrollToTop';

describe('the back-to-top arrow', () => {
  it('shows on the AI Tools and AI Startups pages', () => {
    for (const p of ['/tools', '/tools/all', '/tools/category/video', '/tools/cursor', '/startups', '/startups/all', '/startups/qureai']) expect(showsScrollToTop(p), p).toBe(true);
  });
  it('shows nowhere else, the home page included', () => {
    for (const p of ['/', '/jobs', '/events', '/founder/startups', '/funding', '/startups-guide', null]) expect(showsScrollToTop(p), String(p)).toBe(false);
  });
});
