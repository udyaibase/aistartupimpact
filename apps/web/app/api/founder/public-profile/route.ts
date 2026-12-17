import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@udyaibase/database';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { apiRateLimit } from '@/lib/rate-limit';
import { isPublicWebUrl } from '@/lib/founder/listing-validation';
import { logFounderActivity } from '@/lib/founder/activity';
import { CITY_MAX, HEADLINE_MAX, cleanExpertise, cleanOpenTo, handleProblem, toHandle } from '@/lib/founder/handle';
import { forgetPublicFounder, getPublicFounder } from '@/lib/founder/public-profile';
import { cleanSocialLink } from '@/lib/security/profile-links';
import { handleIsTaken } from '@/lib/founder/assign-handle';

export const dynamic = 'force-dynamic';

const FIELDS = {
  handle: true, name: true, headline: true, role: true, company: true, previousCompany: true, city: true, bio: true,
  expertise: true, linkedin: true, twitter: true, website: true, github: true, openTo: true, profileHiddenAt: true, profileHiddenReason: true,
} as const;

/** The founder's own public-profile fields, whether the page is live, and whether the public switch is on. */
export async function GET() {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const [me, settings] = await Promise.all([
    prisma.founderUser.findUnique({ where: { id: guard.session.userId }, select: FIELDS }),
    prisma.founder_settings.findFirst({ where: { user_id: guard.session.userId }, select: { public_profile: true } }),
  ]);
  if (!me) return NextResponse.json({ success: false, error: 'Please sign in again.' }, { status: 401 });
  const visible = settings?.public_profile ?? true;
  const live = visible && me.handle ? !!(await getPublicFounder(me.handle)) : false;
  const { profileHiddenAt, profileHiddenReason, ...profile } = me;
  return NextResponse.json({ success: true, profile, visible, live, takenDown: profileHiddenAt ? { reason: profileHiddenReason } : null });
}

const LINK_HELP = 'Links must be full web addresses, like https://example.com';
const link = z.string().trim().max(500).refine((v) => v === '' || isPublicWebUrl(v), LINK_HELP);
/** No angle brackets: these fields are shown on a public page. */
const plain = (label: string, max: number) =>
  z.string().trim().max(max, `${label} must be ${max} characters or fewer`).refine((v) => !/[<>]/.test(v), `${label} can’t contain < or >`);

const schema = z.object({
  handle: z.string().trim().max(60),
  headline: plain('Headline', HEADLINE_MAX),
  role: plain('Role', 100),
  city: plain('City', CITY_MAX),
  bio: plain('About', 1000),
  expertise: z.array(z.string().max(100)).max(30),
  // Checked below with the shared rule: on their own site, a bare user name is completed.
  linkedin: z.string().trim().max(500),
  twitter: z.string().trim().max(500),
  website: link,
  github: z.string().trim().max(500).optional(),
  company: plain('Company', 100).optional(),
  previousCompany: plain('Previous company', 100).optional(),
  openTo: z.array(z.string().max(30)).max(20).optional(),
});

/** Save the public-profile fields. A new handle must be free; the old one is kept so its address redirects. */
export async function PUT(request: NextRequest) {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const { userId } = guard.session;
  const limited = await tooMany(apiRateLimit, `founder-public-profile:${userId}`);
  if (limited) return limited;

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message || 'Check the form and try again.' }, { status: 400 });
  }
  const input = parsed.data;
  // LinkedIn, X and GitHub links must really be on those sites: a "LinkedIn" link that leads elsewhere is how
  // visitors to a public page get tricked. Same rule as onboarding and the account profile.
  const social = { linkedin: cleanSocialLink('linkedin', input.linkedin), twitter: cleanSocialLink('twitter', input.twitter), github: cleanSocialLink('github', input.github ?? '') };
  for (const field of ['linkedin', 'twitter', 'github'] as const) {
    const r = social[field];
    if (!r.ok) return NextResponse.json({ success: false, field, error: r.error }, { status: 400 });
  }
  const cleaned = (f: 'linkedin' | 'twitter' | 'github') => { const r = social[f]; return r.ok ? r.value : null; };
  const handle = toHandle(input.handle);
  const problem = handleProblem(handle);
  if (problem) return NextResponse.json({ success: false, field: 'handle', error: `Profile address: ${problem}` }, { status: 400 });

  const me = await prisma.founderUser.findUnique({ where: { id: userId }, select: { handle: true } });
  if (!me) return NextResponse.json({ success: false, error: 'Please sign in again.' }, { status: 401 });

  if (handle !== me.handle) {
    // Taken by another founder now, or kept for someone else's old address.
    if (await handleIsTaken(handle, userId)) {
      return NextResponse.json({ success: false, field: 'handle', error: 'That profile address is taken. Try another.' }, { status: 409 });
    }
  }

  try {
    await prisma.$transaction(async (tx) => {
      if (handle !== me.handle) {
        // Going back to one of their own old handles frees it from the history.
        await tx.founderHandleHistory.deleteMany({ where: { handle, founderId: userId } });
        if (me.handle) {
          await tx.founderHandleHistory.upsert({ where: { handle: me.handle }, create: { handle: me.handle, founderId: userId }, update: { founderId: userId } });
        }
      }
      await tx.founderUser.update({
        where: { id: userId },
        data: {
          handle,
          headline: input.headline || null,
          role: input.role || null,
          city: input.city || null,
          bio: input.bio || null,
          expertise: cleanExpertise(input.expertise),
          linkedin: cleaned('linkedin'),
          twitter: cleaned('twitter'),
          website: input.website || null,
          // Sent by the current form; an older open tab leaves these as they were.
          ...(input.github !== undefined ? { github: cleaned('github') } : {}),
          ...(input.company !== undefined ? { company: input.company || null } : {}),
          ...(input.previousCompany !== undefined ? { previousCompany: input.previousCompany || null } : {}),
          ...(input.openTo !== undefined ? { openTo: cleanOpenTo(input.openTo) } : {}),
          updatedAt: new Date(),
        },
      });
    });
  } catch (error: any) {
    // Two people saving the same new handle at once: the unique index decides.
    if (error?.code === 'P2002') {
      return NextResponse.json({ success: false, field: 'handle', error: 'That profile address is taken. Try another.' }, { status: 409 });
    }
    console.error('Public profile save error:', error);
    return NextResponse.json({ success: false, error: 'Couldn’t save. Please try again.' }, { status: 500 });
  }

  await forgetPublicFounder(handle, me.handle);
  await logFounderActivity(userId, 'profile_updated', { request });
  return NextResponse.json({ success: true, handle });
}
