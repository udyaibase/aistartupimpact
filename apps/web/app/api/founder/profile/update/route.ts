import { NextRequest, NextResponse } from 'next/server';
import { cleanPersonName, personNameProblem } from '@/lib/security/person-name';
import { apiRateLimit, checkRateLimit, getClientIdentifier } from '@/lib/rate-limit';
import { isPublicWebUrl } from '@/lib/founder/listing-validation';
import { cleanSocialLink, isAllowedAvatarUrl, type SocialField } from '@/lib/security/profile-links';
import { sql } from '@/lib/db';
import { founderApi } from '@/lib/founder/api-session';
import { z } from 'zod';
import { logFounderActivity } from '@/lib/founder/activity';
import { revalidatePath } from 'next/cache';
import { ensureFounderHandle } from '@/lib/founder/assign-handle';
import { forgetPublicFounder } from '@/lib/founder/public-profile';

export const dynamic = 'force-dynamic';
const LINK_HELP = 'Links must be full web addresses, like https://example.com';
const link = z.string().trim().max(500).refine(isPublicWebUrl, LINK_HELP).optional().or(z.literal(''));
/**
 * LinkedIn and X: an https link on that site, or a bare user name (turned into the full link). A link on any other
 * site is refused with the reason, the same rule as the site profile and onboarding (lib/security/profile-links).
 */
const social = (field: SocialField) => z.string().trim().max(500).optional().or(z.literal(''))
  .superRefine((v, ctx) => { const r = cleanSocialLink(field, v ?? ''); if (!r.ok) ctx.addIssue({ code: 'custom', message: r.error }); })
  .transform((v) => { const r = cleanSocialLink(field, v ?? ''); return r.ok ? r.value ?? '' : ''; });
/** No angle brackets: these fields are shown on public pages and in emails. */
const plain = (label: string, max: number) => z.string().trim().max(max, `${label} must be ${max} characters or fewer`).refine((v) => !/[<>]/.test(v), `${label} can’t contain < or >`);

const updateProfileSchema = z.object({
  name: z.string().superRefine((v, ctx) => { const problem = personNameProblem(v); if (problem) ctx.addIssue({ code: 'custom', message: problem }); }).transform(cleanPersonName),
  company: plain('Company', 100).optional(),
  role: plain('Role', 100).optional(),
  // Digits with the usual separators, or empty.
  phone: z.string().trim().refine((v) => v === '' || (/^\+?[0-9 ()-]{7,20}$/.test(v) && (v.match(/[0-9]/g)?.length ?? 0) >= 7), 'Enter a valid phone number, like +91 98765 43210').optional(),
  bio: z.string().trim().max(1000, 'Bio must be 1,000 characters or fewer').optional(),
  avatar: z.string().trim().max(1000).optional(),
  linkedin: social('linkedin'),
  twitter: social('twitter'),
  website: link,
});

export async function POST(request: NextRequest) {
  const { success: withinLimit } = await checkRateLimit(apiRateLimit, getClientIdentifier(request));
  if (!withinLimit) return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 });

  try {
    // Check authentication
    const guard = await founderApi();
    if (guard.error) return guard.error;
    const session = guard.session;

    const body = await request.json();
    const validated = updateProfileSchema.parse(body);

    // The photo already on the profile may stay; a new one must be an upload (or the Google photo).
    if (validated.avatar) {
      const [current] = await sql`SELECT avatar FROM "FounderUser" WHERE id = ${session.userId} LIMIT 1`;
      if (validated.avatar !== current?.avatar && !isAllowedAvatarUrl(validated.avatar)) {
        return NextResponse.json({ error: 'Upload your photo here instead of pasting a link.' }, { status: 400 });
      }
    }

    // Update profile with raw SQL
    await sql`
      UPDATE "FounderUser"
      SET 
        name = ${validated.name},
        company = ${validated.company || null},
        role = ${validated.role || null},
        phone = ${validated.phone || null},
        bio = ${validated.bio || null},
        avatar = ${validated.avatar || null},
        linkedin = ${validated.linkedin || null},
        twitter = ${validated.twitter || null},
        website = ${validated.website || null},
        "updatedAt" = NOW()
      WHERE id = ${session.userId}
    `;

    // Name, photo, bio and links are all on the public page: make sure it has an address, and drop its cached copy
    // (otherwise an edit here would not show there for several minutes).
    const handle = await ensureFounderHandle(session.userId, validated.name).catch(() => null);
    await forgetPublicFounder(handle).catch(() => {});
    if (handle) revalidatePath(`/founders/${handle}`);

    await logFounderActivity(session.userId, 'profile_updated', { request });

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully'
    });

  } catch (error: any) {
    console.error('Profile update error:', error);

    if (error.name === 'ZodError') {
      return NextResponse.json(
        { error: error.issues?.[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: 'Failed to update profile. Please try again.' },
      { status: 500 }
    );
  }
}
