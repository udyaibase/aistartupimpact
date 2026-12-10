import { Prisma, type PrismaClient } from '@prisma/client';

/**
 * Checks the staff audit log has not been altered. Shared by the admin's "Check now" button and the daily job.
 *
 * Every entry's hash is re-computed and must point at the entry before it (the chain is built by database
 * triggers, migration 20261211090000_audit_trail). An edited entry, or a gap where one was removed from the
 * middle, is returned in `broken`. The oldest entries may be gone: retention removes them and that is not a break.
 *
 * The chain alone cannot show that the NEWEST entries were removed, so each daily run saves a checkpoint (latest
 * number and hash) and the next check confirms that entry is still there, unchanged.
 */
export interface AuditIntegrity {
  ok: boolean; entries: number; firstSeq: number | null; lastSeq: number | null; headHash: string | null;
  broken: number[];
  /** Set when the last good checkpoint's entry is missing or different: the newest entries were removed or replaced. */
  checkpointProblem: string | null;
  lastCheckpointAt: string | null;
}

type Db = Pick<PrismaClient, '$queryRaw' | 'auditCheckpoint'>;

export async function checkAuditIntegrity(db: Db): Promise<AuditIntegrity> {
  const [summary, broken, checkpoint] = await Promise.all([
    db.$queryRaw<{ n: bigint; first: number | null; last: number | null; head: string | null }[]>(Prisma.sql`
      SELECT count(*) AS n, min(seq) AS first, max(seq) AS last, (SELECT hash FROM "AuditLog" ORDER BY seq DESC NULLS LAST LIMIT 1) AS head FROM "AuditLog"`),
    db.$queryRaw<{ seq: number | null }[]>(Prisma.sql`
      SELECT x.seq FROM (
        SELECT a.seq, a.hash, a."prevHash", audit_log_digest(a."prevHash", a) AS calc,
          lag(a.hash) OVER (ORDER BY a.seq) AS before_hash, lag(a.seq) OVER (ORDER BY a.seq) AS before_seq
        FROM "AuditLog" a
      ) x
      WHERE x.seq IS NULL OR x.hash IS NULL OR x.hash <> x.calc
        OR (x.before_seq IS NOT NULL AND (x.seq <> x.before_seq + 1 OR x."prevHash" IS DISTINCT FROM x.before_hash))
      ORDER BY x.seq NULLS FIRST LIMIT 50`),
    db.auditCheckpoint.findFirst({ where: { ok: true, lastSeq: { not: null } }, orderBy: { checkedAt: 'desc' } }),
  ]);
  const s = summary[0];
  const bad = broken.map((b) => b.seq ?? 0);

  let checkpointProblem: string | null = null;
  if (checkpoint?.lastSeq != null && checkpoint.headHash) {
    const kept = await db.$queryRaw<{ hash: string | null }[]>(Prisma.sql`SELECT hash FROM "AuditLog" WHERE seq = ${checkpoint.lastSeq}`);
    const day = checkpoint.checkedAt.toISOString().slice(0, 10);
    if (!kept.length) checkpointProblem = `Entry no. ${checkpoint.lastSeq}, the latest one on ${day}, is no longer in the log. The newest entries were removed.`;
    else if (kept[0].hash !== checkpoint.headHash) checkpointProblem = `Entry no. ${checkpoint.lastSeq} no longer matches what was recorded on ${day}. It was replaced.`;
  }

  return {
    ok: bad.length === 0 && !checkpointProblem, entries: Number(s?.n ?? 0), firstSeq: s?.first ?? null, lastSeq: s?.last ?? null,
    headHash: s?.head ?? null, broken: bad, checkpointProblem, lastCheckpointAt: checkpoint?.checkedAt.toISOString() ?? null,
  };
}

/** Runs the check and saves the result as today's checkpoint. Returns the check and the saved row's id. */
export async function saveAuditCheckpoint(db: Db): Promise<{ result: AuditIntegrity; checkpointId: string }> {
  const result = await checkAuditIntegrity(db);
  const problem = result.ok ? null
    : [result.broken.length ? `Entries that do not match the chain: ${result.broken.slice(0, 20).join(', ')}` : '', result.checkpointProblem ?? ''].filter(Boolean).join(' ');
  const row = await db.auditCheckpoint.create({
    data: { ok: result.ok, entries: result.entries, firstSeq: result.firstSeq, lastSeq: result.lastSeq, headHash: result.headHash, problem },
  });
  return { result, checkpointId: row.id };
}
