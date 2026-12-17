import { NextRequest, NextResponse } from 'next/server';
import { getUserSession } from '@/lib/user-session';
import { sql } from '@/lib/db';
import { followAsUser, publicStartup, setEmailUpdatesAsUser, unfollowAsUser } from '@/lib/startups/follow';
import { apiRateLimit, checkRateLimit } from '@/lib/rate-limit';
import { prisma } from '@udyaibase/database';

export const dynamic = 'force-dynamic';

/**
 * The signed-in visitor's startups. Saving a startup became following it (StartupFollow, see lib/startups/follow.ts);
 * this address is kept so the Saved list and anything else that saved a startup keeps working: the list is who they
 * follow, saving follows, and unsaving unfollows.
 */

// GET - the startups they follow
export async function GET() {
  try {
    const session = await getUserSession();
    if (!session?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const startups = await sql`
      SELECT
        f.id as "savedId",
        f."createdAt"::text as "savedAt",
        f."emailUpdates",
        s.id,
        s.name,
        s.slug,
        s.tagline,
        s."logoUrl",
        s.stage,
        s."headquartersCity",
        s."isVerified"
      FROM "StartupFollow" f
      INNER JOIN "Startup" s ON s.id = f."startupId"
      WHERE f."userId" = ${session.id}
        AND f."confirmedAt" IS NOT NULL AND f."unsubscribedAt" IS NULL
        AND s."deletedAt" IS NULL
      ORDER BY f."createdAt" DESC
    `;
    return NextResponse.json({ startups });
  } catch (error) {
    console.error('Error fetching followed startups:', error);
    return NextResponse.json({ error: 'Failed to fetch saved startups' }, { status: 500 });
  }
}

// POST - follow a startup (by slug)
export async function POST(request: NextRequest) {
  try {
    const session = await getUserSession();
    if (!session?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { startupId } = await request.json();
    if (!startupId || typeof startupId !== 'string') return NextResponse.json({ error: 'Startup slug required' }, { status: 400 });
    const startup = await publicStartup(startupId.slice(0, 200));
    if (!startup) return NextResponse.json({ error: 'Startup not found' }, { status: 404 });

    await followAsUser(startup.id, { id: session.id, email: session.email });
    return NextResponse.json({ success: true, message: 'Following' });
  } catch (error) {
    console.error('Error following startup:', error);
    return NextResponse.json({ error: 'Failed to save startup' }, { status: 500 });
  }
}

// PATCH - weekly email on or off: for one startup they follow (`startupId` = its slug), or for all of them
export async function PATCH(request: NextRequest) {
  try {
    const session = await getUserSession();
    if (!session?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const limit = await checkRateLimit(apiRateLimit, `startup-follow:user:${session.id}`);
    if (!limit.success) return NextResponse.json({ error: 'Too many requests. Try again in a minute.' }, { status: 429 });

    const body = await request.json().catch(() => ({}));
    if (typeof body?.emailUpdates !== 'boolean') return NextResponse.json({ error: 'Nothing to change' }, { status: 400 });
    let only: string | undefined;
    if (body.startupId != null) {
      if (typeof body.startupId !== 'string') return NextResponse.json({ error: 'Startup slug required' }, { status: 400 });
      const startup = await prisma.startup.findFirst({ where: { slug: body.startupId.slice(0, 200) }, select: { id: true } });
      if (!startup) return NextResponse.json({ error: 'Startup not found' }, { status: 404 });
      only = startup.id;
    }
    const changed = await setEmailUpdatesAsUser({ id: session.id }, body.emailUpdates, only);
    return NextResponse.json({ success: true, emailUpdates: body.emailUpdates, changed });
  } catch (error) {
    console.error('Error changing follow emails:', error);
    return NextResponse.json({ error: 'Failed to change emails' }, { status: 500 });
  }
}

// DELETE - unfollow a startup (by slug)
export async function DELETE(request: NextRequest) {
  try {
    const session = await getUserSession();
    if (!session?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const startupId = new URL(request.url).searchParams.get('startupId');
    if (!startupId) return NextResponse.json({ error: 'Startup slug required' }, { status: 400 });
    const startup = await prisma.startup.findFirst({ where: { slug: startupId.slice(0, 200) }, select: { id: true } });
    if (startup) await unfollowAsUser(startup.id, { id: session.id, email: session.email });
    return NextResponse.json({ success: true, message: 'Unfollowed' });
  } catch (error) {
    console.error('Error unfollowing startup:', error);
    return NextResponse.json({ error: 'Failed to unsave startup' }, { status: 500 });
  }
}
