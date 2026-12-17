import { NextResponse } from 'next/server';
import { connection } from 'next/server';
import { isSitemapSection, sitemapLinks, sitemapXml } from '@/lib/seo/sitemap-parts';

const SITE_URL = 'https://udyaibase.com';

/**
 * Parts 2, 3, ... of a section's sitemap, for when it has more pages than one file may hold (lib/seo/sitemap-parts.ts).
 * Part 1 is the section's usual /<section>/sitemap.xml. robots.txt lists a part only once the section needs it.
 */
export async function GET(_request: Request, props: { params: Promise<{ section: string; page: string }> }) {
  await connection();
  const { section, page } = await props.params;
  const part = Number(page.replace(/\.xml$/, ''));
  if (!isSitemapSection(section) || !Number.isInteger(part) || part < 2 || part > 200) return new NextResponse('Not found', { status: 404 });
  try {
    const links = await sitemapLinks(section, part);
    if (!links.length) return new NextResponse('Not found', { status: 404 });
    return new NextResponse(sitemapXml(SITE_URL, section, links), {
      headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
    });
  } catch (err) {
    console.error('sitemap part error:', err instanceof Error ? err.message : err);
    return new NextResponse('Temporarily unavailable', { status: 503, headers: { 'Retry-After': '600' } });
  }
}
