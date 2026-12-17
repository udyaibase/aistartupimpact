import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { hasSignedInHint, SIGNED_IN_HINT, signedInHintOptions } from '@/lib/auth/signed-in-hint';
import { config } from '@/middleware';

const src = (p: string) => readFileSync(resolve(__dirname, '../..', p), 'utf8');

describe('what one page view costs', () => {
  it('middleware no longer asks the database about every startup and tool page', () => {
    const mw = src('middleware.ts');
    expect(mw).not.toContain('ANY("previousSlugs")');
    // The pages still send old addresses to the new one, when the address is not found.
    expect(src('app/(public)/startups/[slug]/page.tsx')).toContain('ANY("previousSlugs")');
    expect(src('app/(public)/tools/[slug]/page.tsx')).toContain('ANY("previousSlugs")');
  });

  it('middleware runs on public pages only for someone who has the sign-in cookie', () => {
    const publicPages = ['/', '/tools/:path*', '/startups/:path*', '/jobs/:path*', '/events/:path*'];
    for (const source of publicPages) {
      expect(config.matcher).not.toContain(source);
      expect(config.matcher).toContainEqual({ source, has: [{ type: 'cookie', key: 'user-token' }] });
    }
    // Still for everyone: the portals, the API (cross-site request check), embeds and comparison addresses.
    for (const m of ['/founder/:path*', '/employer/:path*', '/organizer/:path*', '/api/:path*', '/embed/:path*', '/tools/compare/:path*']) expect(config.matcher).toContain(m);
  });

  it('a visitor who is not signed in does not ask the server who they are', () => {
    const provider = src('components/UserProvider.tsx');
    expect(provider).toContain("ask = localStorage.getItem(SESSION_HINT) === '1' || hasSignedInHint(document.cookie)");
    // If the browser's storage can't be read, ask, as before: nobody is wrongly shown as signed out.
    expect(provider).toContain('catch { ask = true; }');
    expect(provider).toContain('if (ask) { fetchSession(); return; }');
  });

  it('every way of signing in to the website leaves the hint the browser can read', () => {
    const setters = ['app/api/user/auth/verify-2fa/route.ts', 'app/api/user/auth/google/callback/route.ts', 'app/api/user/auth/bridge-session/route.ts', 'app/api/user/auth/login/route.ts', 'lib/user-session.ts', 'lib/auth/web-user-session.ts'];
    for (const f of setters) {
      const text = src(f);
      const signIns = (text.match(/\.set\('user-token'/g) ?? []).length;
      expect(signIns, f).toBeGreaterThan(0);
      expect((text.match(/\.set\(SIGNED_IN_HINT, '1', signedInHintOptions\)/g) ?? []).length, f).toBe(signIns);
    }
  });

  it('the hint says nothing and proves nothing: it is readable, and the real sign-in is not', () => {
    expect(signedInHintOptions.httpOnly).toBe(false);
    expect(hasSignedInHint(`a=1; ${SIGNED_IN_HINT}=1; b=2`)).toBe(true);
    expect(hasSignedInHint(`a=1; x${SIGNED_IN_HINT}=1`)).toBe(false);
    expect(hasSignedInHint(`${SIGNED_IN_HINT}=0`)).toBe(false);
    expect(hasSignedInHint('')).toBe(false);
    expect(src('lib/user-session.ts')).toMatch(/cookieStore\.set\('user-token', token, \{\s+httpOnly: true/);
  });

  it('the Submit buttons use the page’s sign-in state and look further only when pressed', () => {
    const button = src('components/auth/FounderActionButton.tsx');
    expect(button).toContain('const { user: siteUser, loading } = useUser();');
    expect(button).not.toContain("fetch('/api/user/session')");
    expect(button).not.toContain('useEffect');
    expect(button.indexOf("fetch('/api/auth/session')")).toBeGreaterThan(button.indexOf('const handleClick = async () => {'));
  });

  it('the counter job writes to the job log only when it saved something, failed, or once an hour', () => {
    const route = src('app/api/admin/flush-counters/route.ts');
    expect(route).toContain('if (!worked && !hourlyNote) return response;');
    expect(route).toContain("request.headers.get('authorization') !== `Bearer ${cronSecret}`");
  });
});

describe('search engines see each page as itself', () => {
  it('the site-wide layout no longer gives every page the home page as its address', () => {
    expect(src('app/layout.tsx')).not.toContain("alternates: { canonical: '/' }");
    expect(src('app/(public)/page.tsx')).toContain("export const metadata: Metadata = { alternates: { canonical: '/' } };");
  });

  it('the legal pages have their own title and address', () => {
    for (const [page, title] of [['privacy', 'Privacy Policy'], ['terms', 'Terms & Conditions'], ['disclaimer', 'Legal Disclaimer'], ['refund', 'Refund & Cancellation Policy']] as const) {
      const text = src(`app/(public)/${page}/page.tsx`);
      expect(text).toContain(`title: '${title}'`);
      expect(text).toContain(`alternates: { canonical: '/${page}' }`);
    }
  });

  it('there is one robots file (the generated one), no leftover admin page, and a not-found page that is not indexed', () => {
    expect(existsSync(resolve(__dirname, '../../public/robots.txt'))).toBe(false);
    expect(existsSync(resolve(__dirname, '../../public/run-migration.html'))).toBe(false);
    expect(existsSync(resolve(__dirname, '../../app/robots.ts'))).toBe(true);
    expect(src('app/not-found.tsx')).toContain('robots: { index: false, follow: true }');
  });
});

describe('the plain lists are served from the page cache', () => {
  it('the tools list and the founders list do not read the request', () => {
    for (const f of ['app/(public)/tools/all/page.tsx', 'app/(public)/tools/all/AllTools.tsx', 'app/(public)/tools/all/p/[n]/page.tsx', 'app/(public)/founders/page.tsx', 'app/(public)/founders/FoundersList.tsx']) {
      const text = src(f);
      expect(text, f).not.toMatch(/searchParams|cookies\(\)|headers\(\)/);
    }
    expect(src('app/(public)/tools/all/page.tsx')).toContain('export const revalidate = 300;');
    expect(src('app/(public)/tools/all/p/[n]/page.tsx')).toContain('export const revalidate = 300;');
    expect(src('app/(public)/founders/page.tsx')).toContain('export const revalidate = 300;');
  });

  it('addresses stay the same: a page number or a search is sent to the page that reads it', async () => {
    const cfg = (await import('../../next.config.mjs')).default as { rewrites: () => Promise<{ beforeFiles: { source: string; destination: string; has: { type: string; key: string }[] }[] }> };
    const { beforeFiles } = await cfg.rewrites();
    expect(beforeFiles).toContainEqual({ source: '/tools/all', has: [{ type: 'query', key: 'page', value: '(?<n>[0-9]{1,4})' }], destination: '/tools/all/p/:n' });
    expect(beforeFiles.filter((r) => r.source === '/founders').map((r) => r.has[0].key).sort()).toEqual(['city', 'page', 'q', 'topic']);
    // Each page of the tools list still names its own address for search engines.
    expect(src('app/(public)/tools/all/AllTools.tsx')).toContain('const url = page > 1 ? `${SITE}/tools/all?page=${page}` : `${SITE}/tools/all`;');
  });

  it('speed numbers are sampled, and site settings are kept for a minute instead of read every time', () => {
    expect(src('app/layout.tsx')).toContain('<SpeedInsights sampleRate={0.2} />');
    for (const f of ['lib/seo-config.ts', 'lib/brand.ts']) {
      const text = src(f);
      expect(text).toContain('if (kept && kept.mark === mark && Date.now() - kept.at < KEEP_MS) return kept.value;');
      // A failed read is not kept; the last good values are used.
      expect(text).toContain('if (value) { kept = { at: Date.now(), mark, value }; return value; }');
    }
  });
});
