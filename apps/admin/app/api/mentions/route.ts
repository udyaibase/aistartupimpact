import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@udyaibase/database';

export async function GET(req: NextRequest) {
  const session: any = await getServerSession(authOptions);
  if (!session?.user || !['SUPER_ADMIN', 'EDITOR_IN_CHIEF', 'SENIOR_WRITER', 'WRITER'].includes(session.user.role)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get('q')?.trim();
  if (!q || q.length < 2) {
    return NextResponse.json({ results: [] });
  }

  const pattern = `%${q}%`;
  const prefix = `${q}%`;

  try {
    // Only entries with a live public page, so every tag links somewhere. A founder has one when their account is
    // live, they haven't hidden their profile, and they have an approved startup or tool or a published story
    // (the same rules as the page itself: apps/web/lib/founder/public-profile.ts).
    const [startups, tools, founders] = await Promise.all([
      prisma.$queryRaw`
        SELECT id, name, slug, "logoUrl" as avatar, "tagline"
        FROM "Startup"
        WHERE "deletedAt" IS NULL AND "isApproved" = true
          AND name ILIKE ${pattern}
        ORDER BY (lower(name) = lower(${q})) DESC, (name ILIKE ${prefix}) DESC, length(name), name
        LIMIT 4
      ` as Promise<any[]>,
      prisma.$queryRaw`
        SELECT id, name, slug, "logoUrl" as avatar, "tagline"
        FROM "AiTool"
        WHERE "deletedAt" IS NULL AND status = 'APPROVED'
          AND name ILIKE ${pattern}
        ORDER BY (lower(name) = lower(${q})) DESC, (name ILIKE ${prefix}) DESC, length(name), name
        LIMIT 4
      ` as Promise<any[]>,
      prisma.$queryRaw`
        SELECT fu.id, fu.name, fu.handle AS slug, fu.avatar,
               COALESCE(NULLIF(fu.headline, ''), NULLIF(concat_ws(' at ', NULLIF(fu.role, ''), NULLIF(fu.company, '')), ''), 'Founder') AS tagline
        FROM "FounderUser" fu
        WHERE fu.handle IS NOT NULL AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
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
      ` as Promise<any[]>,
    ]);

    const results = [
      ...startups.map((s: any) => ({
        type: 'startup' as const,
        id: s.id,
        name: s.name,
        slug: s.slug,
        avatar: s.avatar,
        subtitle: s.tagline || '',
      })),
      ...tools.map((t: any) => ({
        type: 'tool' as const,
        id: t.id,
        name: t.name,
        slug: t.slug,
        avatar: t.avatar,
        subtitle: t.tagline || '',
      })),
      ...founders.map((f: any) => ({
        type: 'founder' as const,
        id: f.id,
        name: f.name,
        slug: f.slug,
        avatar: f.avatar,
        subtitle: f.tagline || '',
      })),
    ];

    return NextResponse.json({ results });
  } catch (error: any) {
    console.error('Mentions search error:', error);
    return NextResponse.json({ results: [] });
  }
}
