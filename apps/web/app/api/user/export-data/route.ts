import { NextRequest, NextResponse } from 'next/server';
import { logWebUserActivity } from '@/lib/user-activity';
import { prisma } from '@udyaibase/database';
import { getUserSession } from '@/lib/user-session';
import { checkRateLimit, getClientIdentifier, strictRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const identifier = getClientIdentifier(request);
    const { success } = await checkRateLimit(strictRateLimit, identifier);
    if (!success) return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });

    const session = await getUserSession();
    if (!session) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const user = await prisma.webUser.findUnique({
      where: { id: session.id },
      select: {
        id: true, email: true, name: true, bio: true,
        twitter: true, linkedin: true, instagram: true, facebook: true, github: true,
        termsAcceptedAt: true, createdAt: true, updatedAt: true,
        // Everything else we hold on the account itself, except secrets (password hash, two-step secret, tokens).
        slug: true, avatar: true, termsVersion: true, ageConfirmedAt: true, emailVerifiedAt: true, lastLoginAt: true, pendingEmail: true,
        primaryIntent: true, jobPrefs: true, referralSource: true, referralDetail: true, city: true,
      },
    });

    if (!user) {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    const [reviews, savedJobs, newsletterSubscription, emailLogs, savedTools, savedStartups, savedEvents, savedStories] = await Promise.all([
      prisma.startupReview.findMany({
        where: { userId: user.id },
        select: { id: true, rating: true, title: true, body: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.jobBoardSaved.findMany({
        where: { userId: user.id },
        select: { id: true, createdAt: true },
      }),
      prisma.newsletterSubscriber.findUnique({
        where: { email: user.email },
        select: {
          email: true, isActive: true, emailVerified: true,
          subscribedAt: true, unsubscribedAt: true, source: true,
        },
      }),
      prisma.emailLog.findMany({
        where: { to: user.email },
        select: { type: true, subject: true, status: true, sentAt: true },
        orderBy: { sentAt: 'desc' },
        take: 200,
      }),
      prisma.savedTool.findMany({
        where: { userId: user.id },
        select: { toolSlug: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      // Startups they follow (saving a startup became following it), with what they agreed to and when.
      prisma.startupFollow.findMany({
        where: { OR: [{ userId: user.id }, { email: user.email.toLowerCase() }] },
        select: { createdAt: true, source: true, emailUpdates: true, consentText: true, consentAt: true, confirmedAt: true, unsubscribedAt: true, Startup: { select: { slug: true, name: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.savedEvent.findMany({
        where: { userId: user.id },
        select: { createdAt: true, Event: { select: { slug: true, title: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.savedArticle.findMany({
        where: { userId: user.id },
        select: { createdAt: true, Article: { select: { slug: true, title: true } } },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Records about this person that hang off their email, not their account: without them the copy was incomplete.
    const email = user.email.toLowerCase();
    const byEmail = { equals: email, mode: 'insensitive' as const };
    const [jobApplications, eventRegistrations, jobAlerts, companyAlerts, eventUpdates, talentProfile, readingHistory, sessions, privacyRequests] = await Promise.all([
      prisma.jobBoardApplication.findMany({
        where: { OR: [{ email: byEmail }, { webUserId: user.id }] },
        select: {
          fullName: true, email: true, phone: true, city: true, linkedinUrl: true, portfolioUrl: true, githubUrl: true, coverLetter: true,
          experienceYears: true, noticePeriodDays: true, currentCompany: true, expectedCtcLakh: true, status: true, appliedAt: true,
          consentAt: true, consentText: true, Listing: { select: { title: true, Employer: { select: { companyName: true } } } },
        },
        orderBy: { appliedAt: 'desc' },
      }).catch(() => []),
      prisma.eventRegistration.findMany({
        where: { OR: [{ guestEmail: byEmail }, { userId: user.id }] },
        select: {
          guestName: true, guestEmail: true, guestPhone: true, guestCompany: true, guestRole: true, guestOccupation: true, status: true,
          whatsappConsent: true, registeredAt: true, amountPaise: true, paymentStatus: true, event: { select: { title: true, slug: true } },
        },
        orderBy: { registeredAt: 'desc' },
      }).catch(() => []),
      prisma.jobAlertSubscription.findMany({ where: { email: byEmail }, select: { category: true, city: true, workType: true, consentAt: true, consentText: true, unsubscribedAt: true } }).catch(() => []),
      prisma.jobBoardCareersSubscriber.findMany({ where: { email: byEmail }, select: { consentAt: true, consentText: true, createdAt: true } }).catch(() => []),
      prisma.eventSubscriber.findMany({ where: { email: byEmail }, select: { name: true, locationCity: true, subscribed: true, consentAt: true, consentText: true, unsubscribedAt: true } }).catch(() => []),
      prisma.jobBoardOpenProfile.findMany({ where: { webUserId: user.id }, select: { headline: true, experienceYears: true, skills: true, city: true, workMode: true, noticePeriodDays: true, currentCompany: true, visibleUntil: true } }).catch(() => []),
      prisma.webUserInteraction.findMany({ where: { userId: user.id }, select: { action: true, entityType: true, entityId: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1000 }).catch(() => []),
      prisma.webUserSession.findMany({ where: { webUserId: user.id }, select: { createdAt: true, expiresAt: true, ipAddress: true, userAgent: true } }).catch(() => []),
      prisma.privacyRequest.findMany({ where: { email: byEmail }, select: { kind: true, status: true, createdAt: true, dueAt: true, resolvedAt: true, nomineeName: true, nomineeEmail: true, nomineeRelation: true } }).catch(() => []),
    ]);

    const exportData = {
      exportedAt: new Date().toISOString(),
      // Who receives your data when you use these features (DPDP: the people and services your data is shared with).
      sharedWith: {
        jobApplications: 'The company you applied to. An AI summary is made by OpenAI from your application with your contact details removed.',
        eventRegistrations: 'The host of each event you registered for.',
        serviceProviders: 'Listed in section 4 of the Privacy Policy: hosting, database, email, payments, file storage and error monitoring.',
      },
      profile: user,
      jobApplications: jobApplications.map(({ Listing, ...a }) => ({ ...a, job: Listing?.title ?? null, company: Listing?.Employer?.companyName ?? null })),
      eventRegistrations: eventRegistrations.map(({ event, ...r }) => ({ ...r, event: event?.title ?? null, eventSlug: event?.slug ?? null })),
      jobAlerts, companyAlerts, eventUpdates, talentProfile, readingHistory, signIns: sessions, privacyRequests,
      reviews,
      savedJobs,
      savedTools,
      followedStartups: savedStartups.map(({ Startup, ...f }) => ({ slug: Startup.slug, name: Startup.name, ...f })),
      savedEvents: savedEvents.map((s) => ({ slug: s.Event.slug, title: s.Event.title, savedAt: s.createdAt })),
      savedStories: savedStories.map((s) => ({ slug: s.Article.slug, title: s.Article.title, savedAt: s.createdAt })),
      newsletterSubscription,
      emailsReceived: emailLogs,
    };

    await logWebUserActivity({ id: user.id, email: user.email }, 'data_downloaded', { request });

    return new NextResponse(JSON.stringify(exportData, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="udyaibase-user-data-${new Date().toISOString().split('T')[0]}.json"`,
      },
    });
  } catch (error) {
    console.error('User data export error:', error);
    return NextResponse.json({ success: false, error: 'Failed to export data' }, { status: 500 });
  }
}
