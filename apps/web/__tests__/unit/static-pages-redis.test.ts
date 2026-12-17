import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * 17 December 2026: the first visit to a job page or a company's careers page showed "This page couldn't load".
 * Those pages are cached pages built on first visit. While one was being built, the settings check read Redis with
 * fetch(cache: 'no-store'), and Next.js refuses that inside a cached page ("Page changed from static to dynamic
 * at runtime"). Every Redis client that a cached page can reach while it renders must use cache: 'default'.
 */
describe('Redis clients that run while cached pages are built', () => {
  it('the settings check uses a client that keeps pages cacheable', () => {
    const s = src('lib/settings-fresh.ts');
    expect(s).toContain("new Redis({ url, token, cache: 'default' })");
    expect(s).not.toMatch(/new Redis\(\{ url, token \}\)/);
  });
  it('the page cache does the same', () => {
    expect(src('lib/cache.ts')).toContain("new Redis({ url, token, cache: 'default' })");
  });
  it('the site settings every page reads go through that check', () => {
    expect(src('lib/seo-config.ts')).toContain("from \"@/lib/settings-fresh\"");
    expect(src('lib/brand.ts')).toContain("from \"@/lib/settings-fresh\"");
  });
});
