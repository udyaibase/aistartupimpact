import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(join(process.cwd(), 'app/(public)', p), 'utf8');
const IMAGES = ['india-ai/opengraph-image.tsx', 'india-ai/twitter-image.tsx', 'tools/[slug]/opengraph-image.tsx', 'startups/[slug]/opengraph-image.tsx', 'stories/[slug]/opengraph-image.tsx', 'news/[slug]/opengraph-image.tsx'];

describe('share images', () => {
  it('are kept for an hour instead of being drawn for every request', () => {
    for (const f of IMAGES) {
      const src = read(f);
      expect(src, f).toContain('export const revalidate = 3600;');
      expect(src, f).not.toMatch(/runtime = 'edge'/); // an edge image can't be kept in the page cache
    }
  });

  it('read the slug from the awaited params', () => {
    for (const f of IMAGES.filter((x) => x.includes('[slug]'))) {
      const src = read(f);
      expect(src, f).toContain('const { slug } = await params;');
      expect(src, f).not.toContain('params.slug');
    }
  });

  it('the tool card asks only for columns the table has', () => {
    const src = read('tools/[slug]/opengraph-image.tsx');
    expect(src).toContain('LEFT JOIN "ToolCategory" c ON c.id = t."categoryId"');
    expect(src).toContain("t.status IN ('APPROVED', 'FEATURED')");
  });

  it('tool and startup pages let Next write the image address (the hand-written one did not exist)', () => {
    for (const f of ['tools/[slug]/page.tsx', 'startups/[slug]/page.tsx']) {
      expect(read(f), f).not.toContain('}/opengraph-image`');
    }
  });
});

import { buildArticleMetadata } from '@/lib/seo';

describe('share picture of an article', () => {
  const base = { title: 'T', slug: 't', excerpt: 'e' };
  it('uses the cover when there is one', () => {
    const m: any = buildArticleMetadata({ ...base, type: 'NEWS', coverImage: 'https://media.udyaibase.com/c.png' });
    expect(m.openGraph.images[0].url).toBe('https://media.udyaibase.com/c.png');
  });
  it('news and stories without a cover name no picture, so their own title card is used', () => {
    for (const type of ['NEWS', 'FOUNDER_STORY', undefined]) {
      const m: any = buildArticleMetadata({ ...base, type });
      expect(m.openGraph.images).toBeUndefined();
      expect(m.twitter.images).toBeUndefined();
    }
  });
  it('an opinion without a cover keeps the site picture (it has no card)', () => {
    const m: any = buildArticleMetadata({ ...base, type: 'OPINION' });
    expect(m.openGraph.images[0].url).toContain('/og-image.webp');
  });
});
