import { verifyUserToken } from '@/lib/user-session';
import { watchForProbe } from '@/lib/security/probe-watch';
import { cleanPersonName, personNameProblem } from '@/lib/security/person-name';
import { SOCIAL_FIELDS, cleanSocialLink, isOwnMediaUrl, type SocialField } from '@/lib/security/profile-links';
import { jwtSecret } from '@/lib/jwt-secret';
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';
const JWT_SECRET = jwtSecret(process.env.USER_JWT_SECRET, 'USER_JWT_SECRET');

export async function PUT(request: NextRequest) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get('user-token')?.value;

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ids = await verifyUserToken(token);
    if (!ids) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const { userId, email } = ids;

    const body = await request.json();
    const { bio, avatar } = body;

    // Social links: only an https address on the site it names (or a bare user name, which is turned into one).
    const links = {} as Record<SocialField, string | null>;
    const sent = {} as Record<SocialField, boolean>;
    for (const field of SOCIAL_FIELDS) {
      sent[field] = body[field] !== undefined;
      const cleaned = cleanSocialLink(field, body[field]);
      if (!cleaned.ok) {
        watchForProbe({ who: email || userId, where: `a profile ${field} link`, texts: [typeof body[field] === 'string' ? body[field] : null] });
        return NextResponse.json({ error: cleaned.error }, { status: 400 });
      }
      links[field] = cleaned.value;
    }
    // The picture: only one uploaded to our own storage, never an address on someone else's server.
    if (avatar !== undefined && avatar !== null && avatar !== '' && !isOwnMediaUrl(avatar)) {
      watchForProbe({ who: email || userId, where: 'a profile picture address', texts: [typeof avatar === 'string' ? avatar : null] });
      return NextResponse.json({ error: 'Upload a picture from your device.' }, { status: 400 });
    }
    if (bio !== undefined && bio !== null && typeof bio !== 'string') {
      return NextResponse.json({ error: 'Bio must be text' }, { status: 400 });
    }

    // The name is copied to the founder and organizer profiles below and used in emails: the one name rule applies.
    let name: string | null = null;
    if (body.name !== undefined && body.name !== null && body.name !== '') {
      const nameProblem = personNameProblem(body.name);
      if (nameProblem) {
        watchForProbe({ who: email || userId, where: 'a profile name', texts: [typeof body.name === 'string' ? body.name : null] });
        return NextResponse.json({ error: nameProblem }, { status: 400 });
      }
      name = cleanPersonName(body.name);
    }
    if (bio && bio.length > 500) {
      return NextResponse.json({ error: 'Bio must be less than 500 characters' }, { status: 400 });
    }

    // Update WebUser. A field that was not sent keeps its value: saving only a new picture used to blank the
    // bio and every link.
    await sql`
      UPDATE "WebUser"
      SET 
        name = COALESCE(${name || null}, name),
        bio = CASE WHEN ${bio !== undefined} THEN ${bio ?? null} ELSE bio END,
        twitter = CASE WHEN ${sent.twitter} THEN ${links.twitter} ELSE twitter END,
        linkedin = CASE WHEN ${sent.linkedin} THEN ${links.linkedin} ELSE linkedin END,
        instagram = CASE WHEN ${sent.instagram} THEN ${links.instagram} ELSE instagram END,
        facebook = CASE WHEN ${sent.facebook} THEN ${links.facebook} ELSE facebook END,
        github = CASE WHEN ${sent.github} THEN ${links.github} ELSE github END,
        avatar = COALESCE(${avatar || null}, avatar)
      WHERE id = ${userId}
    `;

    // Sync name and avatar to linked workspace profiles (if they exist)
    if (email && (name || avatar)) {
      if (name) {
        await sql`UPDATE "FounderUser" SET name = ${name} WHERE email = ${email.toLowerCase()}`;
        await sql`UPDATE "EventOrganizer" SET name = ${name} WHERE email = ${email.toLowerCase()}`;
        await sql`UPDATE "UnifiedUser" SET name = ${name} WHERE email = ${email.toLowerCase()}`;
      }
      if (avatar) {
        await sql`UPDATE "FounderUser" SET avatar = ${avatar} WHERE email = ${email.toLowerCase()}`;
        await sql`UPDATE "EventOrganizer" SET avatar = ${avatar} WHERE email = ${email.toLowerCase()}`;
        await sql`UPDATE "UnifiedUser" SET avatar = ${avatar} WHERE email = ${email.toLowerCase()}`;
      }
    }

    // Fetch updated user
    const users = await sql`
      SELECT id, email, name, bio, twitter, linkedin, instagram, facebook, github, avatar, slug
      FROM "WebUser"
      WHERE id = ${userId}
      LIMIT 1
    `;

    if (users.length === 0) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, user: users[0] });
  } catch (error) {
    console.error('Profile update error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
