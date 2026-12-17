import { NextRequest, NextResponse } from 'next/server';
import { verifyUserToken } from '@/lib/user-session';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Tools one request may ask about: a full page of the list, with room to spare. */
export const UPVOTES_MAX_SLUGS = 60;

/**
 * Upvote state for many tools at once: ?slugs=a,b,c → { a: { count, upvoted }, ... }.
 * A page of tools used to ask once per card (24 requests, each with its own database queries); now the page asks
 * once. `upvoted` is only ever true for the signed-in person asking.
 */
export async function GET(request: NextRequest) {
  const slugs = [...new Set((request.nextUrl.searchParams.get('slugs') ?? '').split(',').map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,120}$/i.test(s)))].slice(0, UPVOTES_MAX_SLUGS);
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!slugs.length) return NextResponse.json({}, { headers });
  try {
    const [tools, ids] = await Promise.all([
      sql`SELECT id, slug, "upvoteCount" FROM "AiTool" WHERE slug = ANY(${slugs}::text[]) AND "deletedAt" IS NULL`,
      verifyUserToken(request.cookies.get('user-token')?.value),
    ]);
    const rows = tools as { id: string; slug: string; upvoteCount: number | null }[];
    const mine = ids && rows.length
      ? new Set(((await sql`SELECT "toolId" FROM "ToolUpvote" WHERE "userId" = ${ids.userId} AND "toolId" = ANY(${rows.map((t) => t.id)}::text[])`) as { toolId: string }[]).map((r) => r.toolId))
      : new Set<string>();
    return NextResponse.json(Object.fromEntries(rows.map((t) => [t.slug, { count: t.upvoteCount || 0, upvoted: mine.has(t.id) }])), { headers });
  } catch {
    // The buttons keep the counts the page came with.
    return NextResponse.json({}, { headers });
  }
}
