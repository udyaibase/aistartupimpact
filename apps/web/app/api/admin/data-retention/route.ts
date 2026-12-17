import { NextRequest, NextResponse } from 'next/server';
import { anonymiseOldRegistrations } from '@/lib/privacy/erase-by-email';
import { STAFF_AUDIT_RETENTION_DAYS, WEB_USER_ACTIVITY_RETENTION_DAYS, integritySentence } from '@udyaibase/utils/audit-trail';
import { sendEmail } from '@/lib/email/send';
import { prisma, saveAuditCheckpoint } from '@udyaibase/database';
import { setListingStatus } from '@/lib/jobs/listing-status';
import { remindClosedJobsWaiting, tellTeamJobExpired } from '@/lib/employer/closing';
import { deleteResume } from '@/lib/jobs/resume-storage';
import { runPlanMaintenance } from '@/lib/employer/billing';
import { runHiringMaintenance } from '@/lib/employer/lifecycle';
import { runNetworkMaintenance } from '@/lib/network/intros';
import { rescoreReviews } from '@/lib/jobs/skill-rescore';
import { runHostPlanMaintenance } from '@/lib/events/billing';
import { finishRecentlyApprovedEvents, processSuspendedEvents } from '@/lib/events/trust';
import { expireTicketHolds } from '@/lib/events/tickets';
import { refreshPendingPayouts } from '@/lib/events/payouts';
import { trackCronRoute } from '@/lib/ops/cron';
import { runScheduledOrganizerDeletions } from '@/lib/organizer-auth/account-deletion';
import { sizePendingLogos } from '@/lib/media/logo-sizes';
import { refreshPaths, refreshSections } from '@/lib/revalidate';
import { sendPendingCreditNotes, sendPendingInvoices } from '@/lib/billing/invoice';
import { refreshExchangeRates } from '@/lib/fx';
import { invalidateCache } from '@/lib/cache';
import { deadlineIn } from '@/lib/email/bulk';
import { opsAlert } from '@/lib/ops/alert';
import { DIRECTORY_TOOLS_MAX } from '@/lib/db';
import { FUNDING_ROUNDS_KEY } from '@/lib/funding/rounds';

export const dynamic = 'force-dynamic';
// About forty clean-up steps run here one after another: give them the full five minutes (the default is far less).
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  return trackCronRoute('data-retention', () => runCleanup(request));
}

export async function POST(request: NextRequest) {
  return trackCronRoute('data-retention', () => runCleanup(request));
}

async function runCleanup(request: NextRequest) {
  try {
    const authHeader = request.headers.get('authorization');
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const now = new Date();
    const results: Record<string, number> = {};

    // Each group of clean-up work is a step on its own: if one fails, the others still run and the failure is
    // reported; if the run gets near its time limit, the steps not started are left for tomorrow (each one is safe
    // to run a day late). Before, one failure or one slow step stopped everything after it.
    const overTime = deadlineIn(270_000);
    const failedSteps: string[] = [];
    const skippedSteps: string[] = [];
    const step = async (name: string, work: () => Promise<void>) => {
      if (overTime()) { skippedSteps.push(name); return; }
      try {
        await work();
      } catch (err) {
        failedSteps.push(name);
        console.error(`[data-retention] step failed: ${name}`, err instanceof Error ? err.message : err);
      }
    };

    // Legal hold (admin > Audit log): while one is active no log is deleted or trimmed, so records needed for a
    // court case, complaint or investigation survive. Everything else in this job still runs. If the check itself
    // fails, assume a hold: keeping a log a day longer is recoverable, deleting one is not.
    const holdActive = await prisma.legalHold.count({ where: { releasedAt: null } }).then((n) => n > 0).catch(() => true);
    results.legalHoldActive = holdActive ? 1 : 0;

    // Daily check that the staff audit log has not been altered, before anything below removes its oldest entries.
    // The result is saved as a checkpoint (latest entry number and hash); tomorrow's check confirms that entry is
    // still there, which is how removal of the newest entries is caught. A failure emails the owner at once.
    try {
      const { result, checkpointId } = await saveAuditCheckpoint(prisma);
      results.auditLogIntact = result.ok ? 1 : 0;
      if (!result.ok) {
        const sent = await sendEmail({
          to: process.env.AUDIT_ALERT_EMAIL || process.env.PRIVACY_INBOX_EMAIL || 'privacy@udyaibase.com',
          subject: 'Action needed: the Udyaibase staff audit log failed its daily check',
          type: 'audit_integrity_alert',
          html: `<div style="font-family: sans-serif; max-width: 600px;">
            <p>The daily check of the staff audit log found a problem.</p>
            <p><strong>${integritySentence(result).replace(/[<>&]/g, '')}</strong></p>
            <p>This means an audit entry was changed or removed outside the normal clean-up. Open Admin &gt; Audit log and press "Check now" for the entry numbers. Start a legal hold there to stop all log deletion, then tell your developer and your lawyer before relying on the log.</p>
            <p style="color: #888; font-size: 13px;">Sent automatically by the daily retention job.</p>
          </div>`,
          from: process.env.RESEND_FROM_EMAIL || 'noreply@udyaibase.com',
        }).catch(() => null);
        if (sent?.success) await prisma.auditCheckpoint.update({ where: { id: checkpointId }, data: { alertSentAt: new Date() } }).catch(() => {});
      }
    } catch (err) { console.error('[data-retention] audit integrity', err instanceof Error ? err.message : err); results.auditLogIntact = -1; }

    await step('email logs', async () => {
      // Email logs older than 90 days
      const emailLogCutoff = new Date(now);
      emailLogCutoff.setDate(emailLogCutoff.getDate() - 90);
      if (!holdActive) {
        const emailLogs = await prisma.emailLog.deleteMany({
          where: { sentAt: { lt: emailLogCutoff } },
        });
        results.emailLogsDeleted = emailLogs.count;
      }
    });

    await step('monitoring history and verification records', async () => {
      // Monitoring history: job runs 90 days, AI call records 180 days (cost trends).
      results.cronRunsDeleted = (await prisma.opsCronRun.deleteMany({ where: { startedAt: { lt: new Date(now.getTime() - 90 * 864e5) } } })).count;
      results.aiCallsDeleted = (await prisma.opsAiCall.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 180 * 864e5) } } })).count;
      // Startup verification log (DPDP): IP address and device are kept 12 months (privacy policy §5), then cleared. The rest of the row
      // (who verified, how, with which work email, when) stays as the ownership record for audits and disputes.
      if (!holdActive) results.verificationLogIpsCleared = (await prisma.startupVerificationLog.updateMany({
        where: { createdAt: { lt: new Date(now.getTime() - 365 * 864e5) }, OR: [{ ipAddress: { not: null } }, { userAgent: { not: null } }] },
        data: { ipAddress: null, userAgent: null },
      })).count;
      // Closed transfer links aren't needed after two years; the transfer itself is in the verification log.
      results.oldTransfersDeleted = (await prisma.startupOwnershipTransfer.deleteMany({
        where: { status: { not: 'PENDING' }, createdAt: { lt: new Date(now.getTime() - 730 * 864e5) } },
      })).count;
      await prisma.startupOwnershipTransfer.updateMany({ where: { status: 'PENDING', expiresAt: { lt: now } }, data: { status: 'EXPIRED' } });
    });

    // Cached pages show jobs and events as of when they were built: drop expired jobs and past events daily.
    refreshSections(['jobs', 'events', 'home']);

    await step('invoices, logos and organizer deletions', async () => {
      // Invoices for paid payments not emailed yet (manual admin grants, or a send that failed).
      try { results.invoicesSent = await sendPendingInvoices(50); } catch (err) { console.error('[data-retention] invoices', err); }
      try { results.creditNotesSent = await sendPendingCreditNotes(50); } catch (err) { console.error('[data-retention] credit notes', err); }

      // New logos get their ready-made sizes (64/128/256 WebP) so Cloudflare serves small files.
      try {
        const sizing = await sizePendingLogos(150);
        results.logosSized = sizing.sized;
        if (sizing.rowsUpdated) refreshSections(['startups', 'tools', 'home']);
      } catch (err) {
        console.error('[data-retention] logo sizing failed', err);
      }

      // Organizer accounts whose deletion grace period is over.
      try { results.organizerAccountsDeleted = await runScheduledOrganizerDeletions(); } catch (err) { console.error('[data-retention] organizer deletions', err); }
    });

    await step('soft-deleted registrations', async () => {
      // Soft-deleted event registrations older than 30 days
      const softDeleteCutoff = new Date(now);
      softDeleteCutoff.setDate(softDeleteCutoff.getDate() - 30);
      const softDeletedRegs = await prisma.eventRegistration.findMany({
        where: { deletedAt: { lt: softDeleteCutoff } },
        select: { id: true },
        // A bounded batch a day (the rest waits for tomorrow), so one big backlog can't use up the whole run.
        take: 5000,
      });
      if (softDeletedRegs.length > 0) {
        const regIds = softDeletedRegs.map(r => r.id);
        await prisma.eventRegistrationAnswer.deleteMany({
          where: { registrationId: { in: regIds } },
        });
        const deleted = await prisma.eventRegistration.deleteMany({
          where: { id: { in: regIds } },
        });
        results.softDeletedRegistrationsHardDeleted = deleted.count;
      }
    });

    await step('expired sessions', async () => {
      // Expired sessions older than 30 days (all user types)
      const sessionCutoff = new Date(now);
      sessionCutoff.setDate(sessionCutoff.getDate() - 30);
      // Session rows are the record of sign-ins (with IP address), so they wait for a legal hold too.
      if (!holdActive) {
        const founderSessions = await prisma.founderSession.deleteMany({
          where: { expiresAt: { lt: sessionCutoff } },
        });
        const webUserSessions = await prisma.webUserSession.deleteMany({
          where: { expiresAt: { lt: sessionCutoff } },
        });
        const organizerSessions = await prisma.eventOrganizerSession.deleteMany({
          where: { expiresAt: { lt: sessionCutoff } },
        });
        results.expiredSessionsDeleted = founderSessions.count + webUserSessions.count + organizerSessions.count;
      }
    });

    await step('newsletter records', async () => {
      // Unsubscribe records older than 1 year (keep audit trail for 12 months)
      const unsubCutoff = new Date(now);
      unsubCutoff.setFullYear(unsubCutoff.getFullYear() - 1);
      const unsubs = await prisma.newsletterUnsubscribe.deleteMany({
        where: { unsubscribedAt: { lt: unsubCutoff } },
      });
      results.oldUnsubscribeRecordsDeleted = unsubs.count;

      // Unverified newsletter subscribers older than 7 days (never confirmed)
      const unverifiedCutoff = new Date(now);
      unverifiedCutoff.setDate(unverifiedCutoff.getDate() - 7);
      const unverified = await prisma.newsletterSubscriber.deleteMany({
        where: {
          emailVerified: false,
          isActive: false,
          subscribedAt: { lt: unverifiedCutoff },
        },
      });
      results.unverifiedSubscribersDeleted = unverified.count;
    });

    await step('expired job listings', async () => {
      // Job listings past their closing date. Public pages already hide them via
      // publicListingCondition(); this only keeps dashboards and status in step.
      const expired = await prisma.jobBoardListing.findMany({
        where: { status: 'OPEN', expiresAt: { lte: now }, deletedAt: null },
        select: { id: true },
        take: 1000,
      });
      results.expiredListingsClosed = await setListingStatus(expired.map(l => l.id), 'CLOSED', 'EXPIRED');
      // Closing only stops new applications. Candidates are never rejected or emailed here: the team is told instead,
      // and gets one reminder later if people are still waiting.
      let expiredNotes = 0;
      for (const l of expired) {
        try { if (await tellTeamJobExpired(l.id)) expiredNotes++; } catch (e) { console.error('[retention] expired job note', l.id, e instanceof Error ? e.message : e); }
      }
      results.expiredJobNotes = expiredNotes;
      try { results.closedJobReminders = await remindClosedJobsWaiting(now); } catch (e) { console.error('[retention] closed job reminders', e instanceof Error ? e.message : e); }
    });

    await step('orphan resumes', async () => {
      // Resumes uploaded but never submitted: deleted within 24 hours (promised in the apply consent text).
      const orphanCutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);
      const orphans = await prisma.jobBoardResumeUpload.findMany({
        where: { applicationId: null, createdAt: { lt: orphanCutoff } },
        select: { id: true, key: true },
        take: 500,
      });
      let orphansDeleted = 0;
      for (const o of orphans) {
        try {
          await deleteResume(o.key);
          await prisma.jobBoardResumeUpload.delete({ where: { id: o.id } });
          orphansDeleted++;
        } catch (err) {
          console.error('Orphan resume cleanup failed:', o.id, err instanceof Error ? err.message : err);
        }
      }
      results.orphanResumesDeleted = orphansDeleted;
    });

    await step('employer plans', async () => {
      // Employer plans: reminders, lapses, featured placement.
      Object.assign(results, await runPlanMaintenance(now));
    });
    await step('hiring maintenance', async () => {
      // Hiring nudges and candidate data retention (DPDP).
      Object.assign(results, await runHiringMaintenance(now));
    });
    await step('open to opportunities', async () => {
      // "Open to opportunities": expire unanswered requests, renewal reminders, delete ended profiles.
      Object.assign(results, await runNetworkMaintenance(now));
    });
    await step('review rescoring', async () => {
      // Skills dictionary changed (approved in admin): recompute stored AI review scores by code. No AI calls.
      results.reviewsRescored = (await rescoreReviews({ now }).catch(() => ({ rescored: 0 }))).rescored;
    });
    await step('event host plans', async () => {
      // Event host plans: reminders and lapses.
      Object.assign(results, await runHostPlanMaintenance(now));
    });
    await step('approved events', async () => {
      // Events an admin approved: featured placement and the first-event free Boost (safe to repeat).
      results.approvedEventsFinished = await finishRecentlyApprovedEvents(now);
    });
    await step('suspended organizers', async () => {
      // Organizers suspended by an admin: tell attendees of their cancelled events and refund paid tickets.
      results.suspendedEventsHandled = await processSuspendedEvents();
    });
    await step('ticket holds', async () => {
      // Unpaid ticket holds (they stop counting after 15 minutes anyway; this tidies their status).
      Object.assign(results, await expireTicketHolds(now));
    });
    await step('payouts, exchange rates and old registrations', async () => {
      // Hosts waiting on Razorpay KYC review: re-check (fallback if the account webhook was missed).
      try { results.payoutsActivated = await refreshPendingPayouts(); } catch (err) { console.error('[data-retention] payouts', err); }
      // USD→INR: today's published rate (the full history on the first run), then funding rounds converted at their
      // announcement-date rate. A failure here never stops the rest of the job.
      try {
        const fx = await refreshExchangeRates();
        results.exchangeRatesAdded = fx.ratesAdded;
        results.fundingRoundsConverted = fx.roundsUpdated;
        if (fx.roundsUpdated > 0) await invalidateCache(FUNDING_ROUNDS_KEY).catch(() => {});
      } catch (err) { console.error('[data-retention] exchange rates', err); }

      // Event registrations: 12 months after the event ended, the attendee's details are removed (privacy policy §5).
      // The row stays as an anonymous seat for the host's numbers and, for paid tickets, the payment record tax law
      // requires. A certificate keeps the name the attendee asked to have printed on it.
      try {
        results.oldRegistrationsAnonymised = await anonymiseOldRegistrations(now);
      } catch (err) { console.error('[data-retention] old registrations', err); }
    });

    await step('page views and search logs', async () => {
      // Our own page-view counts: 13 months, enough to compare a month with the same month last year. Search logs: 90 days.
      // Older rows may still hold a browser string, or (search) an IP address from before these were made anonymous.
      try {
        results.pageViewsDeleted = (await prisma.pageView.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 396 * 864e5) } } })).count;
        // Rows that still hold a browser string are from before the codes were keyed: their old IP code could be guessed back, so it goes too.
        results.pageViewsScrubbed = (await prisma.pageView.updateMany({ where: { userAgent: { not: null } }, data: { userAgent: null, ipHash: null } })).count;
        // A tool click's IP code is only used to cap repeat clicks within the hour.
        results.toolClickCodesCleared = (await prisma.affiliateClick.updateMany({ where: { ipHash: { not: null }, createdAt: { lt: new Date(now.getTime() - 2 * 864e5) } }, data: { ipHash: null } })).count;
        results.searchLogsDeleted = (await prisma.searchQuery.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 90 * 864e5) } } })).count;
        results.searchLogsScrubbed = Number(await prisma.$executeRaw`
          UPDATE "SearchQuery" SET "ipAddress" = NULL, "userAgent" = NULL, "sessionId" = NULL
          WHERE "userAgent" IS NOT NULL OR "ipAddress" ~ '[.:]' OR length("sessionId") > 16`);
      } catch (err) { console.error('[data-retention] analytics', err); }
    });

    const auditCutoff = new Date(now);
    auditCutoff.setFullYear(auditCutoff.getFullYear() - 1);
    await step('old audit and activity logs', async () => {
      if (!holdActive) {
        // Staff audit log: three years (privacy policy §5), long enough to answer a dispute that arrives late. Only the
        // oldest entries go, so the chain of the ones that stay is still checkable.
        const auditLogs = await prisma.auditLog.deleteMany({
          where: { createdAt: { lt: new Date(now.getTime() - STAFF_AUDIT_RETENTION_DAYS * 864e5) } },
        });
        results.auditLogsDeleted = auditLogs.count;

        // Website user activity: one year. The record that an account was deleted is the exception: it is kept as
        // long as staff audit entries, with its IP address and device cleared after the first year.
        const activityCutoff = new Date(now.getTime() - WEB_USER_ACTIVITY_RETENTION_DAYS * 864e5);
        const longCutoff = new Date(now.getTime() - STAFF_AUDIT_RETENTION_DAYS * 864e5);
        results.webUserActivityDeleted = (await prisma.webUserActivityLog.deleteMany({
          where: { OR: [{ action: { not: 'account_deleted' }, createdAt: { lt: activityCutoff } }, { createdAt: { lt: longCutoff } }] },
        })).count;
        results.deletionRecordIpsCleared = (await prisma.webUserActivityLog.updateMany({
          where: { action: 'account_deleted', createdAt: { lt: activityCutoff }, OR: [{ ipAddress: { not: null } }, { userAgent: { not: null } }] },
          data: { ipAddress: null, userAgent: null },
        })).count;
        results.auditCheckpointsDeleted = (await prisma.auditCheckpoint.deleteMany({ where: { checkedAt: { lt: longCutoff } } })).count;

        // Founder security logs and domain-verification logs (they hold IP addresses): one year.
        results.founderActivityLogsDeleted = (await prisma.founderActivityLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } })).count;
        // Employer and event-host workspace activity logs (IP addresses, masked emails): one year. Never block the rest
        // of the job (e.g. before the table's migration has run).
        results.workspaceActivityLogsDeleted = await prisma.workspaceActivityLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } })
          .then((r) => r.count).catch((e) => { console.error('[data-retention] workspace activity', e); return 0; });
      }
    });
    // Impact scores are worked out again once a day by their own job (/api/admin/impact-scores): it reads every
    // startup, so it gets its own five minutes instead of whatever this job has left.
    await step('careers subscribers', async () => {
      // "Get notified" sign-ups: unconfirmed ones after 30 days, unsubscribed ones after a year.
      results.careersSubscribersDeleted = await prisma.jobBoardCareersSubscriber.deleteMany({
        where: { OR: [
          { confirmedAt: null, consentAt: { lt: new Date(Date.now() - 30 * 86_400_000) } },
          { unsubscribedAt: { lt: auditCutoff } },
        ] },
      }).then((r) => r.count).catch((e) => { console.error('[data-retention] careers subscribers', e); return 0; });
    });
    await step('listing versions and old edits', async () => {
      // Past listing versions and closed review requests: one year, as the privacy policy says.
      results.listingVersionsDeleted = (await prisma.listingVersion.deleteMany({ where: { createdAt: { lt: auditCutoff } } })).count;
      results.closedEditsDeleted = (await prisma.listingPendingEdit.deleteMany({ where: { status: { not: 'PENDING' }, createdAt: { lt: auditCutoff } } })).count;
      if (!holdActive) results.verificationLogsDeleted = (await prisma.startupVerificationLog.deleteMany({ where: { createdAt: { lt: auditCutoff } } })).count;
    });

    // Tools search runs on the server over the whole directory, up to DIRECTORY_TOOLS_MAX. Say so well before the
    // list reaches that, so nobody finds out from tools going missing.
    await step('tools list size', async () => {
      const tools = await prisma.aiTool.count({ where: { status: 'APPROVED', deletedAt: null } });
      results.approvedTools = tools;
      if (tools >= DIRECTORY_TOOLS_MAX * 0.8) {
        await opsAlert('tools-directory-near-limit', `The AI tools list is at ${tools.toLocaleString('en-IN')} of ${DIRECTORY_TOOLS_MAX.toLocaleString('en-IN')} tools`, [
          'Tools search keeps the whole list in the server\'s memory. Past the limit, the newest tools stop appearing in search and filters.',
          'Before that happens, tools search needs its own search engine or database search (see DIRECTORY_TOOLS_MAX in apps/web/lib/db.ts).',
        ]);
      }
    });

    if (failedSteps.length) {
      // Everything else ran. Answer as failed so monitoring alerts, naming the steps to look at.
      return NextResponse.json(
        { success: false, error: `Clean-up steps failed: ${failedSteps.join(', ')}`, results, failedSteps, skippedSteps, executedAt: now.toISOString() },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Data retention cleanup completed',
      results,
      skippedSteps,
      executedAt: now.toISOString(),
    });
  } catch (error) {
    console.error('Data retention cleanup error:', error);
    return NextResponse.json(
      { success: false, error: 'Cleanup failed' },
      { status: 500 }
    );
  }
}
