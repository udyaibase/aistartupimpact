import { prisma } from '@udyaibase/database';
import { IN_PIPELINE } from '@/lib/employer/stages';
import type { JobBoardAppStatus } from '@prisma/client';
import { employerContext } from '@/lib/employer/applications';
import { moveApplications, type EmailTemplate } from '@/lib/employer/pipeline';
import { notifyEmployer } from '@/lib/employer/notify';

/**
 * Closing a job only stops new applications. Everyone who already applied stays where they are, so the team can keep
 * reviewing them (the industry norm: Greenhouse, Lever, Workable and others work the same way).
 *
 * When hiring is done, the team can choose to tell the people still waiting: they move to Rejected with the reason
 * "Position filled or closed" and get one polite email. That only ever happens on an explicit choice, never because
 * a closing date passed. People in Interview or Offer are left alone: the team should tell them personally.
 */
export const STILL_WAITING: JobBoardAppStatus[] = ['APPLIED', 'REVIEWED', 'SHORTLISTED', 'ON_HOLD'];

export const CLOSED_TEMPLATE: EmailTemplate = {
  sendByDefault: true,
  subject: 'Update on the {{jobTitle}} role at {{company}}',
  body: 'Hi {{firstName}},\n\nThank you for applying for the {{jobTitle}} role at {{company}}. We’ve now closed this role, so we won’t be taking your application further this time.\n\nWe appreciate the time you took to apply and wish you the very best in your search.\n\nThe {{company}} team',
};

const waitingWhere = (listingId: string) => ({
  listingId,
  status: { in: STILL_WAITING },
  withdrawnAt: null,
  closingEmailedAt: null,
  // Sourced people who never said they're interested didn't apply: no "role closed" email for them.
  ...IN_PIPELINE,
  NOT: { email: { endsWith: '@deleted.invalid' } },
});

/** How many people would get the closing email if this job closed now (for the confirm step). */
export async function closingPreview(listingId: string): Promise<{ waiting: number; inProgress: number }> {
  const [waiting, inProgress] = await Promise.all([
    prisma.jobBoardApplication.count({ where: waitingWhere(listingId) }),
    prisma.jobBoardApplication.count({ where: { listingId, status: { in: ['INTERVIEW', 'OFFER'] }, withdrawnAt: null } }),
  ]);
  return { waiting, inProgress };
}

/**
 * Sends the closing emails for one job. Safe to run again: each application is marked `closingEmailedAt`, and the
 * move uses a fixed batch key, so nobody is moved or emailed twice. Placeholder (admin-managed) workspaces are skipped.
 */
export async function notifyClosedJob(listingId: string, actorEmail?: string): Promise<{ moved: number; emailed: number; failed: number }> {
  const listing = await prisma.jobBoardListing.findUnique({
    where: { id: listingId },
    select: { id: true, status: true, isGeneral: true, employerId: true, Employer: { select: { email: true, passwordHash: true } } },
  });
  const none = { moved: 0, emailed: 0, failed: 0 };
  if (!listing || listing.status !== 'CLOSED' || listing.isGeneral || listing.Employer.passwordHash === '') return none;

  const apps = await prisma.jobBoardApplication.findMany({ where: waitingWhere(listingId), select: { id: true }, take: 1000 });
  if (!apps.length) return none;
  const ctx = await employerContext(listing.employerId);
  const result = await moveApplications({
    employerId: listing.employerId,
    actorEmail: actorEmail || listing.Employer.email,
    company: ctx.company,
    ids: apps.map((a) => a.id),
    toStatus: 'REJECTED',
    reason: 'POSITION_CLOSED',
    email: { subject: CLOSED_TEMPLATE.subject, body: CLOSED_TEMPLATE.body },
    batchKey: `closed-${listingId}`,
  });
  // Marked even when an earlier attempt already moved them, so a reopened-then-closed job never emails twice.
  await prisma.jobBoardApplication.updateMany({ where: { id: { in: apps.map((a) => a.id) } }, data: { closingEmailedAt: new Date() } });
  return { moved: result.moved, emailed: result.emailed, failed: result.failed };
}

/** Days after closing before the team gets one reminder about candidates still waiting on a closed job. */
export const CLOSED_REMINDER_DAYS = 14;

const waitingCount = (listingId: string) => prisma.jobBoardApplication.count({ where: waitingWhere(listingId) });
const plural = (n: number) => `${n} ${n === 1 ? 'candidate is' : 'candidates are'}`;

/**
 * A job passed its closing date and was closed by the nightly run. Nobody is rejected or emailed: the team is told the
 * job stopped taking applications and how many people are still waiting for a decision.
 */
export async function tellTeamJobExpired(listingId: string): Promise<boolean> {
  const listing = await prisma.jobBoardListing.findUnique({ where: { id: listingId }, select: { title: true, employerId: true, isGeneral: true } });
  if (!listing || listing.isGeneral) return false;
  const waiting = await waitingCount(listingId);
  await notifyEmployer(listing.employerId, {
    type: 'job_expired',
    title: `“${listing.title}” reached its closing date`,
    message: waiting
      ? `It no longer takes new applications. ${plural(waiting)} still waiting for a decision; nothing was sent to them.`
      : 'It no longer takes new applications. Reopen it for 30 days if you still need people.',
    link: `/employer/applications?job=${listingId}`,
  });
  return true;
}

/**
 * One reminder, CLOSED_REMINDER_DAYS after a job closed, when people are still waiting on it. The nightly run looks at
 * jobs that closed in a one-day window, so each job is reminded once without storing anything extra.
 */
export async function remindClosedJobsWaiting(now = new Date()): Promise<number> {
  const day = 86_400_000;
  const to = new Date(now.getTime() - CLOSED_REMINDER_DAYS * day);
  const from = new Date(to.getTime() - day);
  const jobs = await prisma.jobBoardListing.findMany({
    where: { status: 'CLOSED', isGeneral: false, deletedAt: null, closedAt: { gt: from, lte: to } },
    select: { id: true, title: true, employerId: true },
    take: 500,
  });
  let sent = 0;
  for (const j of jobs) {
    const waiting = await waitingCount(j.id);
    if (!waiting) continue;
    await notifyEmployer(j.employerId, {
      type: 'closed_job_waiting',
      title: `${plural(waiting)} still waiting on “${j.title}”`,
      message: `The job closed ${CLOSED_REMINDER_DAYS} days ago. Review them, or tell them the role is filled from the job’s menu.`,
      link: `/employer/applications?job=${j.id}`,
    });
    sent++;
  }
  return sent;
}
