import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * A page that does not exist must answer "not found" (404), never a normal page. On 16 December 2026 the live site
 * answered 200 with "index, follow" for any made-up address under /startups/, so search engines could index it.
 */
describe('missing public pages answer 404', () => {
  it('a missing startup calls notFound(), and keeps its own friendly message', () => {
    const page = src('app/(public)/startups/[slug]/page.tsx');
    expect(page).toContain("import { notFound } from 'next/navigation';");
    expect(page).toMatch(/\n    notFound\(\);\n  \}\n/);
    expect(page).not.toContain('>Startup not found</h1>');
    expect(src('app/(public)/startups/[slug]/not-found.tsx')).toContain('Startup not found');
  });

  it('the other detail pages do the same', () => {
    for (const p of ['tools/[slug]', 'jobs/[slug]', 'events/[slug]', 'founders/[handle]', 'news/[slug]']) {
      expect(src(`app/(public)/${p}/page.tsx`), p).toContain('notFound()');
    }
  });
});
