import { safeReturnPath } from '@/lib/safe-return';
import { redirect } from 'next/navigation';
import { getFounderSession } from '@/lib/founder-auth';
import { prisma } from '@udyaibase/database';
import OnboardingClient from './OnboardingClient';

import { openCofounderInvite } from '@/lib/founder/cofounder-invite';
export const metadata = { title: 'Welcome' };

export default async function OnboardingPage(
  props: {
    searchParams: Promise<{ returnTo?: string }>;
  }
) {
  const searchParams = await props.searchParams;
  const session = await getFounderSession();

  if (!session) {
    redirect('/auth/login');
  }

  const user = await prisma.founderUser.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      email: true,
      name: true,
      company: true,
      companyDomain: true,
      role: true,
      phone: true,
      linkedin: true,
      twitter: true,
      website: true,
      accessDomain: true,
      previousCompany: true,
      bio: true,
      avatar: true,
      onboardingCompleted: true,
      onboardingStep: true,
    },
  });

  if (!user) {
    redirect('/auth/login');
  }

  // If onboarding is complete, redirect to returnTo or dashboard
  if (user.onboardingCompleted) {
    redirect(safeReturnPath(searchParams.returnTo, '/founder/dashboard'));
  }

  // The company website was already given (and proven) at the gate: don't ask for it again from scratch.
  const { accessDomain, ...profile } = user;
  // An invited co-founder: the startup they were invited to is already known, so its name is filled in for them.
  const invite = profile.company ? null : await openCofounderInvite(user.email).catch(() => null);
  const known = { ...profile, company: profile.company || invite?.startupName || null, website: profile.website || (accessDomain ? `https://${accessDomain}` : null) };
  return <OnboardingClient user={known} returnTo={searchParams.returnTo ? safeReturnPath(searchParams.returnTo, '/founder/dashboard') : undefined} />;
}
