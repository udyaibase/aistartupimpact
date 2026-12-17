import { sendEmailBatch } from '@/lib/email/send';
import { JOB_BUDGET_MS, batchKey, deadlineIn, readJobState, writeJobState } from '@/lib/email/bulk';

/**
 * Telling followers about a newly published event, used for series followers and host followers alike.
 *
 * An event is claimed once (so two runs never both announce it), then its followers are read 500 at a time and
 * emailed 100 at a time, however many there are. If the run gets near its time limit in the middle of an event, the
 * place is saved and the next hourly run finishes that event first, so the followers further down the list still
 * get their email.
 */

type Follower = { id: string; email: string };
type Unfinished = { eventId: string; after: string };
type Mail = Parameters<typeof sendEmailBatch>[0][number];

const FOLLOWERS_PER_READ = 500;
/** Each of the two announcers gets this long inside the hourly job, leaving time for the rest of it. */
export const ANNOUNCE_BUDGET_MS = Math.floor(JOB_BUDGET_MS / 2.5);

export async function announceToFollowers<E extends { id: string }>(cfg: {
  /** Name the place is saved under; also the start of each batch's idempotency key. */
  job: string;
  budgetMs?: number;
  /** Events not announced yet. */
  fresh: () => Promise<E[]>;
  /** The same events by id (still published and upcoming), to finish ones a previous run started. */
  byIds: (ids: string[]) => Promise<E[]>;
  /** Mark the event as announced. False when another run got there first. */
  claim: (event: E) => Promise<boolean>;
  /** The next followers after `after` (by id), who should get this email. */
  followers: (event: E, after: string, take: number) => Promise<Follower[]>;
  /** Some of these should not be emailed after all (for example, they follow the series too). */
  keep?: (event: E, followers: Follower[]) => Promise<Follower[]>;
  email: (event: E, follower: Follower) => Mail;
}): Promise<{ events: number; sent: number; failed: number; unfinished: number }> {
  const overTime = deadlineIn(cfg.budgetMs ?? ANNOUNCE_BUDGET_MS);
  const saved = (await readJobState<Unfinished[]>(cfg.job)) ?? [];
  const started = saved.length ? await cfg.byIds(saved.map((u) => u.eventId)) : [];
  const fresh = await cfg.fresh();
  const work: { event: E; after: string; claimed: boolean }[] = [
    ...started.map((event) => ({ event, after: saved.find((u) => u.eventId === event.id)?.after ?? '', claimed: true })),
    ...fresh.filter((e) => !started.some((s) => s.id === e.id)).map((event) => ({ event, after: '', claimed: false })),
  ];

  const left: Unfinished[] = [];
  let sent = 0, failed = 0;
  for (const w of work) {
    if (overTime()) {
      // Not started: it stays unannounced and a later run picks it up. Started: keep its place.
      if (w.claimed) left.push({ eventId: w.event.id, after: w.after });
      continue;
    }
    // Claim first so two runs never email twice.
    if (!w.claimed && !(await cfg.claim(w.event))) continue;
    let after = w.after;
    for (;;) {
      const page = await cfg.followers(w.event, after, FOLLOWERS_PER_READ);
      if (!page.length) break;
      const people = cfg.keep ? await cfg.keep(w.event, page) : page;
      for (let i = 0; i < people.length; i += 100) {
        const batch = people.slice(i, i + 100);
        const results = await sendEmailBatch(batch.map((f) => cfg.email(w.event, f)), { idempotencyKey: batchKey(`${cfg.job}-${w.event.id}`, batch.map((f) => f.id)) });
        const ok = results.filter((r) => r.success).length;
        sent += ok;
        failed += batch.length - ok;
      }
      after = page[page.length - 1]!.id;
      if (page.length < FOLLOWERS_PER_READ) break;
      if (overTime()) { left.push({ eventId: w.event.id, after }); break; }
    }
  }
  if (saved.length || left.length) await writeJobState(cfg.job, left);
  return { events: work.length, sent, failed, unfinished: left.length };
}
