import { NextRequest, NextResponse } from 'next/server';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Who and what a founder can tag with "@" while writing a story: approved startups, approved AI tools, and founders
 * with a live public page. Only things that already have a public page are offered, and only what that page already
 * shows (name, picture, one line) is returned. Signed-in founders only.
 */
export async function GET(request: NextRequest) {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const limited = await tooMany(apiRateLimit, `founder-mentions:${guard.session.userId}`);
  if (limited) return limited;

  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 40);
  if (q.length < 2) return NextResponse.json({ success: true, results: [] });
  // % and _ are wildcards in ILIKE: match them as the characters they are.
  const safe = q.replace(/[\\%_]/g, (c) => `\\${c}`);
  const pattern = `%${safe}%`;
  const prefix = `${safe}%`;

  try {
    const [founders, startups, tools] = await Promise.all([
      sql`
        SELECT fu.handle AS slug, fu.name, fu.avatar,
               COALESCE(NULLIF(fu.headline, ''), NULLIF(concat_ws(' at ', NULLIF(fu.role, ''), NULLIF(fu.company, '')), ''), 'Founder') AS subtitle
        FROM "FounderUser" fu
        WHERE fu.handle IS NOT NULL AND fu.id <> ${guard.session.userId}
          AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
          AND COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id LIMIT 1), true)
          AND fu.name ILIKE ${pattern}
          AND (
            EXISTS (SELECT 1 FROM "Startup" s WHERE (s."ownerId" = fu.id OR s."claimedBy" = fu.id) AND s."isApproved" = true AND s."deletedAt" IS NULL)
          OR EXISTS (SELECT 1 FROM "StartupCofounder" c JOIN "Startup" s ON s.id = c."startupId" WHERE c."founderId" = fu.id AND c.status = 'ACCEPTED' AND s."isApproved" = true AND s."deletedAt" IS NULL)
            OR EXISTS (SELECT 1 FROM "AiTool" t WHERE t."ownerId" = fu.id AND (t.status = 'APPROVED' OR t.status = 'FEATURED') AND t."deletedAt" IS NULL)
            OR EXISTS (SELECT 1 FROM "Article" a WHERE a."founderAuthorId" = fu.id AND a.status = 'PUBLISHED' AND a."deletedAt" IS NULL)
          )
        ORDER BY (lower(fu.name) = lower(${q})) DESC, (fu.name ILIKE ${prefix}) DESC, length(fu.name), fu.name
        LIMIT 4
      `,
      sql`
        SELECT slug, name, "logoUrl" AS avatar, tagline AS subtitle
        FROM "Startup"
        WHERE "deletedAt" IS NULL AND "isApproved" = true AND name ILIKE ${pattern}
        ORDER BY (lower(name) = lower(${q})) DESC, (name ILIKE ${prefix}) DESC, length(name), name
        LIMIT 4
      `,
      sql`
        SELECT slug, name, "logoUrl" AS avatar, tagline AS subtitle
        FROM "AiTool"
        WHERE "deletedAt" IS NULL AND (status = 'APPROVED' OR status = 'FEATURED') AND name ILIKE ${pattern}
        ORDER BY (lower(name) = lower(${q})) DESC, (name ILIKE ${prefix}) DESC, length(name), name
        LIMIT 4
      `,
    ]) as any[][];

    const shape = (type: 'founder' | 'startup' | 'tool', path: string) => (r: any) => ({
      type, name: r.name as string, href: `${path}/${r.slug}`, avatar: (r.avatar as string | null) ?? null, subtitle: (r.subtitle as string | null) ?? '',
    });
    return NextResponse.json({
      success: true,
      results: [...founders.map(shape('founder', '/founders')), ...startups.map(shape('startup', '/startups')), ...tools.map(shape('tool', '/tools'))],
    });
  } catch (error) {
    console.error('[founder/mentions]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ success: true, results: [] });
  }
}
