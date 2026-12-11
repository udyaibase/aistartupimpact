import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIdentifier, apiRateLimit } from '@/lib/rate-limit';
import { ARTICLE_PAGE_SIZE, LIST_KINDS, listArticles, parseListFilters, type ListKind } from '@/lib/articles/list';

export const dynamic = 'force-dynamic';

/**
 * The next page of /stories or /news, or a filtered view of either: ?kind=stories|news&offset=12 plus the list's
 * filters (from, topic, q, range, exclude). The pages themselves are cached with only their first page.
 */
export async function GET(req: NextRequest) {
  const { success } = await checkRateLimit(apiRateLimit, getClientIdentifier(req));
  if (!success) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });

  const get = (key: string) => req.nextUrl.searchParams.get(key);
  const kind = get('kind') as ListKind;
  if (!LIST_KINDS.includes(kind)) return NextResponse.json({ error: 'Unknown list.' }, { status: 400 });
  const offset = Math.min(Math.max(Number.parseInt(get('offset') || '0', 10) || 0, 0), 5000);

  try {
    const { items, total } = await listArticles(kind, parseListFilters(get), { offset, limit: ARTICLE_PAGE_SIZE });
    return NextResponse.json({ items, total }, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120' },
    });
  } catch (e) {
    console.error('article list error:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Could not load the list.' }, { status: 500 });
  }
}
