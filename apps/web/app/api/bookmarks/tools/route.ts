import { NextRequest, NextResponse } from 'next/server';
import { getUserSession } from '@/lib/user-session';
import { sql } from '@/lib/db';
import { setToolEmailUpdatesAsUser } from '@/lib/tools/follow';
import { apiRateLimit, checkRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';
// GET - Get all saved tools for current user
export async function GET(request: NextRequest) {
  try {
    const session = await getUserSession();
    
    if (!session?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const savedTools = await sql`
      SELECT 
        st.id as "savedId",
        st."createdAt"::text as "savedAt",
        st."emailUpdates",
        t.id,
        t.name,
        t.slug,
        t.tagline,
        t."logoUrl",
        t."pricingModel",
        t."avgRating",
        t."reviewCount"
      FROM "SavedTool" st
      INNER JOIN "AiTool" t ON t.slug = st."toolSlug"
      WHERE st."userId" = ${session.id}
        AND t."deletedAt" IS NULL
        AND t.status = 'APPROVED'
      ORDER BY st."createdAt" DESC
    `;

    return NextResponse.json({ tools: savedTools });
  } catch (error) {
    console.error('Error fetching saved tools:', error);
    return NextResponse.json({ error: 'Failed to fetch saved tools' }, { status: 500 });
  }
}

// POST - Save a tool
export async function POST(request: NextRequest) {
  try {
    const session = await getUserSession();
    
    if (!session?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { toolId } = await request.json();

    if (!toolId) {
      return NextResponse.json({ error: 'Tool slug required' }, { status: 400 });
    }

    // Check if already saved
    const existing = await sql`
      SELECT id FROM "SavedTool"
      WHERE "userId" = ${session.id} AND "toolSlug" = ${toolId}
      LIMIT 1
    `;

    if (existing.length > 0) {
      return NextResponse.json({ error: 'Tool already saved' }, { status: 400 });
    }

    // Save the tool
    await sql`
      INSERT INTO "SavedTool" (id, "userId", "toolSlug", "createdAt")
      VALUES (gen_random_uuid(), ${session.id}, ${toolId}, NOW())
    `;
    await sql`UPDATE "AiTool" SET "saveCount" = "saveCount" + 1 WHERE slug = ${toolId}`;

    return NextResponse.json({ success: true, message: 'Tool saved successfully' });
  } catch (error) {
    console.error('Error saving tool:', error);
    return NextResponse.json({ error: 'Failed to save tool' }, { status: 500 });
  }
}

// PATCH - weekly email on or off: for one tool they follow (`toolId` = its slug), or for all of them
export async function PATCH(request: NextRequest) {
  try {
    const session = await getUserSession();
    if (!session?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const limit = await checkRateLimit(apiRateLimit, `tool-follow:user:${session.id}`);
    if (!limit.success) return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });
    const body = await request.json().catch(() => ({}));
    if (typeof body?.emailUpdates !== 'boolean') return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    if (body.toolId != null && typeof body.toolId !== 'string') return NextResponse.json({ error: 'Tool slug required' }, { status: 400 });
    const changed = await setToolEmailUpdatesAsUser(session.id, body.emailUpdates, body.toolId ? String(body.toolId).slice(0, 200) : undefined);
    return NextResponse.json({ success: true, emailUpdates: body.emailUpdates, changed });
  } catch (error) {
    console.error('Error changing tool follow emails:', error);
    return NextResponse.json({ error: 'Failed to change emails' }, { status: 500 });
  }
}

// DELETE - Unsave a tool
export async function DELETE(request: NextRequest) {
  try {
    const session = await getUserSession();
    
    if (!session?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const toolId = searchParams.get('toolId');

    if (!toolId) {
      return NextResponse.json({ error: 'Tool slug required' }, { status: 400 });
    }

    await sql`
      DELETE FROM "SavedTool"
      WHERE "userId" = ${session.id} AND "toolSlug" = ${toolId}
    `;
    await sql`UPDATE "AiTool" SET "saveCount" = GREATEST("saveCount" - 1, 0) WHERE slug = ${toolId}`;

    return NextResponse.json({ success: true, message: 'Tool unsaved successfully' });
  } catch (error) {
    console.error('Error unsaving tool:', error);
    return NextResponse.json({ error: 'Failed to unsave tool' }, { status: 500 });
  }
}
