import { MetadataRoute } from 'next';
import { sql } from '@/lib/db';
import { isBuildPhase } from '@/lib/build-fallback';

export const revalidate = 3600;

const SITE_URL = 'https://udyaibase.com';

/**
 * Public founder pages worth showing in search: the same rules as the page itself (lib/founder/public-profile.ts),
 * plus a headline or a few lines about them, which is what the page uses to decide it may be indexed.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const rows: any[] = await sql`
      SELECT fu.handle, fu."updatedAt" AS "lastModified"
      FROM "FounderUser" fu
      WHERE fu.handle IS NOT NULL
        AND fu."deletedAt" IS NULL AND fu."deactivatedAt" IS NULL AND fu.status <> 'SUSPENDED' AND fu."profileHiddenAt" IS NULL
        AND COALESCE((SELECT public_profile FROM founder_settings WHERE user_id = fu.id LIMIT 1), true)
        AND (length(trim(COALESCE(fu.bio, ''))) >= 40 OR length(trim(COALESCE(fu.headline, ''))) > 0)
        AND (
          EXISTS (SELECT 1 FROM "Startup" s WHERE (s."ownerId" = fu.id OR s."claimedBy" = fu.id) AND s."isApproved" = true AND s."deletedAt" IS NULL)
          OR EXISTS (SELECT 1 FROM "StartupCofounder" c JOIN "Startup" s ON s.id = c."startupId" WHERE c."founderId" = fu.id AND c.status = 'ACCEPTED' AND s."isApproved" = true AND s."deletedAt" IS NULL)
          OR EXISTS (SELECT 1 FROM "AiTool" t WHERE t."ownerId" = fu.id AND (t.status = 'APPROVED' OR t.status = 'FEATURED') AND t."deletedAt" IS NULL)
          OR EXISTS (SELECT 1 FROM "Article" a WHERE a."founderAuthorId" = fu.id AND a.status = 'PUBLISHED' AND a."deletedAt" IS NULL)
        )
      ORDER BY fu."updatedAt" DESC
      LIMIT 20000
    `;
    return [
      { url: `${SITE_URL}/founders`, lastModified: new Date(), changeFrequency: 'daily' as const, priority: 0.7 },
      ...rows.map((r) => ({
      url: `${SITE_URL}/founders/${r.handle}`,
      lastModified: new Date(r.lastModified),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
      })),
    ];
  } catch (error) {
    console.error('Error generating founders sitemap:', error);
    // At runtime keep serving the last good sitemap; only the build falls back.
    if (!isBuildPhase()) throw error;
    return [];
  }
}
