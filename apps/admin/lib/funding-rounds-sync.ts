/**
 * Saving a startup's funding rounds from the admin form without rewriting them.
 *
 * The form used to delete every round and insert them all again on each save. That gave every round a new id
 * and a new public link (/funding/<slug>), and wiped what the form does not show: the source link and the
 * valuation. So opening a startup and pressing Save silently damaged its rounds.
 *
 * Now a save changes only what was changed: a round the form sent back untouched is not written at all, an
 * edited one is updated in place (same id, same link), a new one is inserted, and only a round the admin
 * removed is deleted.
 */
import type { NeonQueryFunction } from '@neondatabase/serverless';

type Sql = NeonQueryFunction<false, false>;

export type IncomingRound = {
  /** The round's id when it already exists; absent for a round added in the form. */
  id?: string;
  roundType: string;
  amountUsd: number; // cents
  amountInr: number; // paise
  /** Which amount the database calculates (the one that was not typed). */
  fxDerived?: 'INR' | 'USD' | null;
  announcedAt: string;
  leadInvestors: string[];
  allInvestors: string[];
  sourceUrl?: string | null;
};

export type StoredRound = {
  id: string; roundType: string; amountUsd: number | string | bigint | null; amountInr: number | string | bigint | null;
  fxDerived: string | null; announcedAt: string | Date; leadInvestors: string[] | null; allInvestors: string[] | null; sourceUrl: string | null;
};

const day = (d: string | Date) => new Date(d).toISOString().slice(0, 10);
const same = (a: string[] | null | undefined, b: string[] | null | undefined) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
/** A source link is kept only if it is a web address; anything else is stored as "none". */
export const cleanSource = (u: string | null | undefined) => {
  const t = (u ?? '').trim();
  if (!t) return null;
  try { const url = new URL(t); return url.protocol === 'http:' || url.protocol === 'https:' ? t : null; } catch { return null; }
};
const fx = (v: string | null | undefined) => (v === 'INR' || v === 'USD' ? v : null);

/** True when the form sent the round back as it is stored. The typed amount is compared; the calculated one is not. */
export function unchanged(stored: StoredRound, incoming: IncomingRound): boolean {
  const typedInr = fx(incoming.fxDerived) === 'USD';
  const before = Number(typedInr ? stored.amountInr ?? 0 : stored.amountUsd ?? 0);
  const after = typedInr ? incoming.amountInr : incoming.amountUsd;
  // The form shows an amount with limited decimals, so reading it back can differ by a hair.
  const closeEnough = before === after || Math.abs(before - after) <= Math.max(1, before * 0.0001);
  return stored.roundType === incoming.roundType && day(stored.announcedAt) === day(incoming.announcedAt) && closeEnough
    && fx(stored.fxDerived) === fx(incoming.fxDerived)
    && same(stored.leadInvestors, incoming.leadInvestors) && same(stored.allInvestors, incoming.allInvestors)
    && (stored.sourceUrl ?? null) === cleanSource(incoming.sourceUrl);
}

/** What a save has to do. Pure, so it can be tested without a database. */
export function planRoundSync(stored: StoredRound[], incoming: IncomingRound[]) {
  const byId = new Map(stored.map((r) => [r.id, r]));
  const kept = new Set<string>();
  const updates: IncomingRound[] = [], inserts: IncomingRound[] = [];
  for (const r of incoming) {
    const old = r.id ? byId.get(r.id) : undefined;
    if (!old || kept.has(old.id)) { inserts.push(r); continue; }
    kept.add(old.id);
    if (!unchanged(old, r)) updates.push(r);
  }
  return { updates, inserts, deletes: stored.filter((r) => !kept.has(r.id)).map((r) => r.id), untouched: kept.size - updates.length };
}

/** Applies a save as one transaction and brings the startup's total up to date. */
export async function syncFundingRounds(sql: Sql, startupId: string, incoming: IncomingRound[]) {
  const stored = await sql`SELECT id, "roundType", "amountUsd", "amountInr", "fxDerived", "announcedAt", "leadInvestors", "allInvestors", "sourceUrl"
    FROM "FundingRound" WHERE "startupId" = ${startupId}` as StoredRound[];
  const plan = planRoundSync(stored, incoming);
  const statements = [
    ...plan.deletes.map((id) => sql`DELETE FROM "FundingRound" WHERE id = ${id} AND "startupId" = ${startupId}`),
    // Only the typed amount is written. The other one is left for the database to work out at the rate of the
    // announcement day (writing a rough figure there would make the database treat it as typed and keep it).
    ...plan.updates.map((r) => (fx(r.fxDerived) === 'USD'
      ? sql`UPDATE "FundingRound" SET "roundType" = ${r.roundType}, "amountInr" = ${r.amountInr}, "fxDerived" = 'USD', "announcedAt" = ${r.announcedAt}::timestamp,
              "leadInvestors" = ${r.leadInvestors}::text[], "allInvestors" = ${r.allInvestors}::text[], "sourceUrl" = ${cleanSource(r.sourceUrl)} WHERE id = ${r.id!} AND "startupId" = ${startupId}`
      : sql`UPDATE "FundingRound" SET "roundType" = ${r.roundType}, "amountUsd" = ${r.amountUsd}, "fxDerived" = 'INR', "announcedAt" = ${r.announcedAt}::timestamp,
              "leadInvestors" = ${r.leadInvestors}::text[], "allInvestors" = ${r.allInvestors}::text[], "sourceUrl" = ${cleanSource(r.sourceUrl)} WHERE id = ${r.id!} AND "startupId" = ${startupId}`)),
    ...plan.inserts.map((r) => sql`INSERT INTO "FundingRound" (id, "startupId", "roundType", "amountUsd", "amountInr", "fxDerived", "announcedAt", "leadInvestors", "allInvestors", "sourceUrl", "createdAt")
      VALUES (gen_random_uuid(), ${startupId}, ${r.roundType}, ${r.amountUsd}, ${r.amountInr}, ${fx(r.fxDerived)}, ${r.announcedAt}::timestamp, ${r.leadInvestors}::text[], ${r.allInvestors}::text[], ${cleanSource(r.sourceUrl)}, NOW())`),
    sql`UPDATE "Startup" SET "totalFundingInr" = (SELECT COALESCE(SUM("amountInr"), 0) FROM "FundingRound" WHERE "startupId" = ${startupId}) WHERE id = ${startupId}`,
  ];
  await sql.transaction(statements);
  return { updated: plan.updates.length, inserted: plan.inserts.length, deleted: plan.deletes.length, untouched: plan.untouched };
}
