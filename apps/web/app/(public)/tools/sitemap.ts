import { MetadataRoute } from 'next';
import { sql } from '@/lib/db';
import { SITEMAP_PART_SIZE } from '@/lib/seo/sitemap-parts';
import { isBuildPhase } from '@/lib/build-fallback';

export const revalidate = 3600;

const SITE_URL = 'https://udyaibase.com';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const listingPage: MetadataRoute.Sitemap[0] = {
    url: `${SITE_URL}/tools`,
    lastModified: new Date(),
    changeFrequency: 'weekly',
    priority: 0.8,
  };

  const allToolsPage: MetadataRoute.Sitemap[0] = {
    url: `${SITE_URL}/tools/all`,
    lastModified: new Date(),
    changeFrequency: 'daily',
    priority: 0.7,
  };

  try {

    const tools = await sql`
      SELECT slug, "updatedAt"
      FROM "AiTool"
      WHERE (status = 'APPROVED' OR status = 'FEATURED') AND "deletedAt" IS NULL
      ORDER BY "updatedAt" DESC, id
      LIMIT ${SITEMAP_PART_SIZE}
    `;

    const toolRoutes: MetadataRoute.Sitemap = (tools as any[]).map((tool) => ({
      url: `${SITE_URL}/tools/${tool.slug}`,
      lastModified: new Date(tool.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    }));

    return [listingPage, allToolsPage, ...toolRoutes];
  } catch (error) {
    console.error('Error generating tools sitemap:', error);
    // At runtime keep serving the last good sitemap; only the build falls back.
    if (!isBuildPhase()) throw error;
    return [listingPage, allToolsPage];
  }
}
