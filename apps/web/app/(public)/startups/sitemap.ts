import { MetadataRoute } from 'next';
import { sql } from '@/lib/db';
import { SITEMAP_PART_SIZE } from '@/lib/seo/sitemap-parts';
import { isBuildPhase } from '@/lib/build-fallback';

export const revalidate = 3600;

const SITE_URL = 'https://udyaibase.com';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listingPage: MetadataRoute.Sitemap[0] = {
    url: `${SITE_URL}/startups`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: 0.8,
  };
  // The full searchable list, linked from the /startups home.
  const allPage: MetadataRoute.Sitemap[0] = { url: `${SITE_URL}/startups/all`, lastModified: new Date(), changeFrequency: 'daily', priority: 0.7 };

  try {

    const startups = await sql`
      SELECT slug, "updatedAt"
      FROM "Startup"
      WHERE "isApproved" = true AND "deletedAt" IS NULL
      ORDER BY "updatedAt" DESC, id
      LIMIT ${SITEMAP_PART_SIZE}
    `;

    const startupRoutes: MetadataRoute.Sitemap = (startups as any[]).map((startup) => ({
      url: `${SITE_URL}/startups/${startup.slug}`,
      lastModified: new Date(startup.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));

    return [listingPage, allPage, ...startupRoutes];
  } catch (error) {
    console.error('Error generating startup sitemap:', error);
    // At runtime keep serving the last good sitemap; only the build falls back.
    if (!isBuildPhase()) throw error;
    return [listingPage, allPage];
  }
}
