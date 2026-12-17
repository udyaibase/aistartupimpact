import { MetadataRoute } from 'next';
import { sql } from '@/lib/db';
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

  try {

    // Only categories that have a listed tool: an empty one has no page (see the category page).
    const categories = await sql`
      SELECT c.slug, c."createdAt"
      FROM "ToolCategory" c
      WHERE c."isActive" = true AND EXISTS (
        SELECT 1 FROM "AiTool" t JOIN "ToolCategory" tc ON tc.id = t."categoryId"
        WHERE t."deletedAt" IS NULL AND t.status IN ('APPROVED', 'FEATURED') AND (tc.id = c.id OR tc."parentId" = c.id)
      )
      ORDER BY c.level ASC, c."sortOrder" ASC
    `;

    const categoryRoutes: MetadataRoute.Sitemap = (categories as any[]).map((cat) => ({
      url: `${SITE_URL}/tools/category/${cat.slug}`,
      lastModified: new Date(cat.createdAt), // ToolCategory has no updatedAt column
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }));

    return [listingPage, ...categoryRoutes];
  } catch (error) {
    console.error('Error generating category sitemap:', error);
    // At runtime keep serving the last good sitemap; only the build falls back.
    if (!isBuildPhase()) throw error;
    return [listingPage];
  }
}
