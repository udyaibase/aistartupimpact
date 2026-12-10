import { prisma } from '@udyaibase/database';
import { eraseApplication } from '@/lib/jobs/candidate-status';

/**
 * What a person's site account does not own but is still about them, found by their email address: job
 * applications, event registrations, alerts and mailing-list entries. Deleting the account erases these too, so
 * "delete my account" means the person is gone from the product, not only from the sign-in table.
 *
 * Rows other people rely on are kept without the person in them: an application stays as an anonymous count for
 * the employer, a registration as an anonymous seat for the host (and its payment record for tax law). Each step
 * is independent: one failing never stops the others, and the daily retention job is the backstop.
 */

/** The personal fields of an event registration, emptied. The row, its ticket and its payment record stay. */
export const ANONYMOUS_REGISTRATION = {
  userId: null, guestName: 'Deleted attendee', guestEmail: null, guestPhone: null, guestCompany: null, guestRole: null,
  guestOccupation: null, whatsappConsent: false, referrerUrl: null, utmSource: null, utmMedium: null, utmCampaign: null,
} as const;

export interface ErasedCounts { applications: number; registrations: number; subscriptions: number }

export async function erasePersonByEmail(emailRaw: string, webUserId?: string | null): Promise<ErasedCounts> {
  const email = emailRaw.trim().toLowerCase();
  const out: ErasedCounts = { applications: 0, registrations: 0, subscriptions: 0 };
  if (!email) return out;
  const safely = async (label: string, work: () => Promise<void>) => {
    try { await work(); } catch (e) { console.error(`[erase] ${label}:`, e instanceof Error ? e.message : 'unknown error'); }
  };

  await safely('applications', async () => {
    const apps = await prisma.jobBoardApplication.findMany({
      where: { OR: [{ email: { equals: email, mode: 'insensitive' } }, ...(webUserId ? [{ webUserId }] : [])] },
      select: { id: true },
    });
    for (const a of apps) { await eraseApplication(a.id); out.applications++; }
  });

  await safely('registrations', async () => {
    const regs = await prisma.eventRegistration.findMany({
      where: { OR: [{ guestEmail: { equals: email, mode: 'insensitive' } }, ...(webUserId ? [{ userId: webUserId }] : [])] },
      select: { id: true },
    });
    if (!regs.length) return;
    const ids = regs.map((r) => r.id);
    await prisma.$transaction([
      prisma.eventRegistrationAnswer.deleteMany({ where: { registrationId: { in: ids } } }),
      // A certificate carries the person's name on a public page: the name goes, the certificate is withdrawn.
      prisma.eventCertificate.updateMany({ where: { registrationId: { in: ids } }, data: { recipientName: 'Deleted attendee', revokedAt: new Date() } }),
      prisma.eventRegistration.updateMany({ where: { id: { in: ids } }, data: ANONYMOUS_REGISTRATION }),
    ]);
    out.registrations = ids.length;
  });

  await safely('subscriptions', async () => {
    const results = await prisma.$transaction([
      prisma.eventSubscriber.deleteMany({ where: { email: { equals: email, mode: 'insensitive' } } }),
      prisma.jobAlertSubscription.deleteMany({ where: { email: { equals: email, mode: 'insensitive' } } }),
      prisma.jobBoardCareersSubscriber.deleteMany({ where: { email: { equals: email, mode: 'insensitive' } } }),
      prisma.newsletterSubscriber.deleteMany({ where: { email: { equals: email, mode: 'insensitive' } } }),
    ]);
    out.subscriptions = results.reduce((n, r) => n + r.count, 0);
  });

  return out;
}

/**
 * Registrations for events that ended more than 12 months ago lose the attendee's details (privacy policy §5).
 * The row stays as an anonymous seat and, for paid tickets, the payment record. Run daily by the retention job;
 * rows already emptied no longer match, so each is handled once.
 */
export async function anonymiseOldRegistrations(now: Date = new Date()): Promise<number> {
  const yearAgo = new Date(now.getTime() - 365 * 864e5);
  const old = await prisma.eventRegistration.findMany({
    where: { event: { endAt: { lt: yearAgo } }, OR: [{ guestEmail: { not: null } }, { guestPhone: { not: null } }, { userId: { not: null } }] },
    select: { id: true }, take: 2000,
  });
  if (!old.length) return 0;
  const ids = old.map((r) => r.id);
  await prisma.eventRegistrationAnswer.deleteMany({ where: { registrationId: { in: ids } } });
  await prisma.eventRegistration.updateMany({ where: { id: { in: ids } }, data: { ...ANONYMOUS_REGISTRATION, guestName: 'Attendee' } });
  return ids.length;
}
