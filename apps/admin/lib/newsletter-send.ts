import { createHash } from 'crypto';
import { prisma } from '@udyaibase/database';

/**
 * Sending a newsletter campaign so that it can stop and carry on.
 *
 * Every subscriber the campaign goes to has one row (NewsletterSend), marked when their copy was accepted by the
 * email service. That gives three things the old "loop over everyone in one go" could not:
 * - a send that is cut short (time limit, an error, a closed tab) carries on with the people who are left;
 * - nobody gets the same campaign twice, however often Send is pressed, and by however many people;
 * - "sent" is a count of copies that were accepted, not of copies that were tried.
 */

export const BATCH = 100;
/** A sender holds the campaign this long past its last batch; a run that died frees it after that. */
export const LOCK_SECONDS = 120;

export interface ClaimedCampaign { id: string; subject: string; previewText: string | null; contentJson: unknown; sendStartedAt: Date; first: boolean }
export interface PendingCopy { id: string; subscriberId: string; email: string; trackingOptOut: boolean }
export type BatchResult = { ok: true } | { ok: false; error: string };
export type SendOutcome =
  | { ok: false; reason: 'not_sendable' }
  | { ok: true; status: 'SENT' | 'SENDING' | 'FAILED'; sent: number; left: number; error: string | null };

export interface NewsletterStore {
  /** Take the campaign for sending. Null when it is sent already, being sent by someone else, or can't be resumed. */
  claim(id: string): Promise<ClaimedCampaign | null>;
  /** One row per active, verified subscriber. Safe to repeat. */
  snapshot(id: string): Promise<void>;
  /** The next copies not sent yet (after `after`, by row id), for people who are still subscribed. */
  pending(id: string, after: string, take: number): Promise<PendingCopy[]>;
  markSent(ids: string[]): Promise<void>;
  markError(ids: string[], error: string): Promise<void>;
  keepLock(id: string): Promise<void>;
  counts(id: string): Promise<{ sent: number; left: number }>;
  /** Save the result and let go of the campaign. */
  finish(id: string, status: 'SENT' | 'SENDING' | 'FAILED', sent: number): Promise<void>;
}

/** The same people in a batch give the same key, so the email service ignores an exact repeat of that batch. */
export const newsletterBatchKey = (campaignId: string, rowIds: string[]) =>
  `newsletter:${campaignId}:${createHash('sha256').update(rowIds.join('\n')).digest('hex').slice(0, 32)}`;

export async function runNewsletterSend<M>(campaignId: string, deps: {
  store: NewsletterStore;
  build: (campaign: ClaimedCampaign, copy: PendingCopy) => M;
  send: (batch: M[], idempotencyKey: string) => Promise<BatchResult>;
  /** True when this run should stop and leave the rest to the next one. */
  overTime: () => boolean;
}): Promise<SendOutcome> {
  const { store } = deps;
  const campaign = await store.claim(campaignId);
  if (!campaign) return { ok: false, reason: 'not_sendable' };

  let stopped: 'time' | 'errors' | null = null;
  let lastError: string | null = null;
  try {
    // The list of who gets it is taken once, on the first run. If that run died before the list was written, there
    // is nothing to send from: take it now. (Without this the campaign could never be sent, and was marked SENT.)
    const empty = !campaign.first && (({ sent, left }) => sent + left === 0)(await store.counts(campaignId));
    if (campaign.first || empty) await store.snapshot(campaignId);
    let after = '';
    let failedInRow = 0;
    for (;;) {
      if (deps.overTime()) { stopped = 'time'; break; }
      const copies = await store.pending(campaignId, after, BATCH);
      if (!copies.length) break;
      // Move past this batch whatever happens, so a batch that fails is not tried again in the same run.
      after = copies[copies.length - 1]!.id;
      const ids = copies.map((c) => c.id);
      const result = await deps.send(copies.map((c) => deps.build(campaign, c)), newsletterBatchKey(campaignId, ids));
      if (result.ok) {
        await store.markSent(ids);
        failedInRow = 0;
      } else {
        lastError = result.error;
        await store.markError(ids, result.error);
        // Three batches refused in a row: the email service is down or at its limit. Stop; the rest can be continued.
        if (++failedInRow >= 3) { stopped = 'errors'; break; }
      }
      await store.keepLock(campaignId);
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Sending stopped';
    stopped = 'errors';
  }
  const { sent, left } = await store.counts(campaignId);
  // A run that broke is never "sent", even when nothing is left to count (the list itself may not exist yet).
  const status = stopped === 'errors' ? 'FAILED' : left === 0 ? 'SENT' : stopped === 'time' ? 'SENDING' : 'FAILED';
  await store.finish(campaignId, status, sent);
  return { ok: true, status, sent, left, error: status === 'FAILED' ? lastError : null };
}

/** The real store, on the database. */
export const newsletterStore: NewsletterStore = {
  async claim(id) {
    // A campaign that began sending before these records existed (SENDING or FAILED with no start time) is refused:
    // nothing says who already has it, so carrying on could email people twice.
    const rows = await prisma.$queryRaw<ClaimedCampaign[]>`
      WITH old AS (SELECT id, status, "sendStartedAt" FROM "NewsletterCampaign" WHERE id = ${id} FOR UPDATE)
      UPDATE "NewsletterCampaign" c
      SET status = 'SENDING', "sendStartedAt" = COALESCE(c."sendStartedAt", NOW()),
          "sendLockUntil" = NOW() + make_interval(secs => ${LOCK_SECONDS}), "updatedAt" = NOW()
      FROM old
      WHERE c.id = old.id
        AND (old.status IN ('DRAFT', 'SCHEDULED') OR (old.status IN ('SENDING', 'FAILED') AND old."sendStartedAt" IS NOT NULL))
        AND (c."sendLockUntil" IS NULL OR c."sendLockUntil" < NOW())
      RETURNING c.id, c.subject, c."previewText", c."contentJson", c."sendStartedAt", (old."sendStartedAt" IS NULL) AS first
    `;
    return rows[0] ?? null;
  },
  async snapshot(id) {
    await prisma.$executeRaw`
      INSERT INTO "NewsletterSend" ("campaignId", "subscriberId")
      SELECT ${id}, s.id FROM "NewsletterSubscriber" s WHERE s."isActive" = true AND s."emailVerified" = true
      ON CONFLICT ("campaignId", "subscriberId") DO NOTHING
    `;
  },
  pending(id, after, take) {
    // Someone who unsubscribed after the campaign started is left out here, at the moment of sending.
    return prisma.$queryRaw<PendingCopy[]>`
      SELECT r.id, r."subscriberId", s.email, s."trackingOptOut"
      FROM "NewsletterSend" r JOIN "NewsletterSubscriber" s ON s.id = r."subscriberId"
      WHERE r."campaignId" = ${id} AND r."sentAt" IS NULL AND r.id > ${after}
        AND s."isActive" = true AND s."emailVerified" = true
      ORDER BY r.id LIMIT ${take}
    `;
  },
  async markSent(ids) {
    await prisma.$executeRaw`UPDATE "NewsletterSend" SET "sentAt" = NOW(), error = NULL WHERE id = ANY(${ids}::text[])`;
  },
  async markError(ids, error) {
    await prisma.$executeRaw`UPDATE "NewsletterSend" SET error = ${error.slice(0, 300)} WHERE id = ANY(${ids}::text[])`;
  },
  async keepLock(id) {
    await prisma.$executeRaw`UPDATE "NewsletterCampaign" SET "sendLockUntil" = NOW() + make_interval(secs => ${LOCK_SECONDS}) WHERE id = ${id}`;
  },
  async counts(id) {
    const rows = await prisma.$queryRaw<{ sent: number; left: number }[]>`
      SELECT COUNT(*) FILTER (WHERE r."sentAt" IS NOT NULL)::int AS sent,
             COUNT(*) FILTER (WHERE r."sentAt" IS NULL AND s."isActive" = true AND s."emailVerified" = true)::int AS left
      FROM "NewsletterSend" r JOIN "NewsletterSubscriber" s ON s.id = r."subscriberId"
      WHERE r."campaignId" = ${id}
    `;
    return { sent: Number(rows[0]?.sent ?? 0), left: Number(rows[0]?.left ?? 0) };
  },
  async finish(id, status, sent) {
    await prisma.$executeRaw`
      UPDATE "NewsletterCampaign"
      SET status = ${status}::"NewsletterCampaignStatus", "totalSent" = ${sent}, "sendLockUntil" = NULL, "updatedAt" = NOW(),
          "sentAt" = CASE WHEN ${status} = 'SENT' THEN COALESCE("sentAt", NOW()) ELSE "sentAt" END
      WHERE id = ${id}
    `;
  },
};
