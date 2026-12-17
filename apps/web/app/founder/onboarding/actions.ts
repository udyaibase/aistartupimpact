'use server';

import { requireFounderAuth, setFounderSession } from '@/lib/founder-auth';
import { cleanPersonName, personNameProblem } from '@/lib/security/person-name';
import { cleanSocialLink, isAllowedAvatarUrl } from '@/lib/security/profile-links';
import { isPublicWebUrl } from '@/lib/founder/listing-validation';
import { prisma } from '@udyaibase/database';
import { revalidatePath } from 'next/cache';
import { ensureFounderHandle } from '@/lib/founder/assign-handle';
import { forgetPublicFounder } from '@/lib/founder/public-profile';

export async function completeOnboardingAction(data: {
  name: string;
  company: string;
  previousCompany?: string;
  role: string;
  phone?: string;
  linkedin?: string;
  twitter?: string;
  website?: string;
  bio?: string;
  avatar?: string;
}) {
  try {
    const session = await requireFounderAuth();

    const name = cleanPersonName(data.name);
    const company = (data.company ?? '').trim();
    const role = (data.role ?? '').trim();
    if (name.length < 2) return { success: false, error: 'Enter your full name.' };
    const nameProblem = personNameProblem(name);
    if (nameProblem) return { success: false, error: nameProblem };
    if (!role) return { success: false, error: 'Choose your role.' };
    if (company.length < 2) return { success: false, error: 'Enter your startup’s name.' };
    if (name.length > 100) return { success: false, error: 'Name must be 100 characters or less.' };
    if (data.bio && data.bio.length > 1000) return { success: false, error: 'Bio must be 1000 characters or less.' };

    // Links are checked, not quietly dropped: the person is told what to fix. LinkedIn and X must be on their own
    // site (a "LinkedIn" link that points elsewhere is how people get tricked); a bare user name is accepted and
    // turned into the full address. The website must be a real web address.
    const linkedin = cleanSocialLink('linkedin', data.linkedin);
    if (!linkedin.ok) return { success: false, error: linkedin.error, field: 'linkedin' as const };
    const twitter = cleanSocialLink('twitter', data.twitter);
    if (!twitter.ok) return { success: false, error: twitter.error, field: 'twitter' as const };
    let website: string | null = null;
    const site = (data.website ?? '').trim();
    if (site) {
      const full = /^https?:\/\//i.test(site) ? site : `https://${site}`;
      if (site.length > 300 || !isPublicWebUrl(full)) return { success: false, error: 'Enter your startup’s website, like https://yourstartup.com', field: 'website' as const };
      website = new URL(full).toString();
    }
    const text = (v: string | undefined, max: number) => (v ?? '').trim().slice(0, max) || null;
    // Optional fields left out (e.g. "Skip for now") keep what's already saved.
    const opt = <T,>(key: keyof typeof data, value: () => T) => (data[key] === undefined ? {} : { [key]: value() });

    await prisma.founderUser.update({
      where: { id: session.userId },
      data: {
        name,
        company: company.slice(0, 100),
        role: role.slice(0, 100),
        ...opt('previousCompany', () => text(data.previousCompany, 200)),
        ...opt('phone', () => text(data.phone, 20)),
        ...opt('linkedin', () => linkedin.value),
        ...opt('twitter', () => twitter.value),
        ...opt('website', () => website),
        ...opt('bio', () => text(data.bio, 1000)),
        // Only a photo uploaded here (or the Google account photo): never an address on someone else's server.
        avatar: data.avatar && isAllowedAvatarUrl(data.avatar) ? data.avatar.slice(0, 500) : null,
        onboardingCompleted: true,
        onboardingStep: 2,
        status: 'ACTIVE',
        updatedAt: new Date(),
      },
    });

    // The profile is public by default: give it its address now (if it has none), and drop any cached copy of the
    // public page so what was just typed is what visitors see.
    const handle = await ensureFounderHandle(session.userId, name).catch(() => null);
    await forgetPublicFounder(handle).catch(() => {});

    // Refresh the session cookie with onboardingCompleted: true
    await setFounderSession(session.userId, session.email, name, true);

    revalidatePath('/founder/dashboard');
    revalidatePath('/founder/onboarding');

    return { success: true };
  } catch (error: any) {
    console.error('Onboarding completion error:', error);
    return { success: false, error: 'Couldn’t save your profile. Try again.' };
  }
}
