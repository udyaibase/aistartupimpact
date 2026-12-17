import { Redis } from '@upstash/redis';
import { prisma } from '@udyaibase/database';

/**
 * View counting without a database write per view.
 *
 * A view, click or share adds 1 to a counter in Redis (one very fast call). Every few minutes a scheduled job
 * (/api/admin/flush-counters) moves the totals into the database in a few statements, however many views there
 * were. Page views are queued the same way and saved in batches.
 *
 * Nothing is lost if a save fails: the counts stay in Redis and the next run saves them. Without Redis (local
 * development) the callers write to the database directly, as before.
 */

let redis: Redis | null = null;
function client(): Redis | null {
  if (redis) return redis;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  redis = new Redis({ url, token });
  return redis;
}

// Local and preview builds share this Redis but use other databases, so they keep their own counters.
const ENV = process.env.VERCEL_ENV === 'production' ? 'prod' : process.env.VERCEL_ENV || 'local';
const PENDING = `ctr:${ENV}:pending`;
const SAVING = `ctr:${ENV}:saving`;
const PAGE_VIEWS = `pv:${ENV}:pending`;
/** If the saving job stops for a long time, the page-view queue is cut here (oldest dropped) so Redis can't fill up. */
const MAX_QUEUED_PAGE_VIEWS = 500_000;

export const DAILY_COLUMNS = ['views', 'clicks', 'shares', 'directViews', 'searchViews', 'socialViews', 'emailViews', 'referralViews'] as const;
export const JOB_COLUMNS = ['viewsCount', 'clicksCount', 'savedCount'] as const;
export type DailyColumn = (typeof DAILY_COLUMNS)[number];
export type JobColumn = (typeof JOB_COLUMNS)[number];

/** Ids we put in a counter name: plain ids only, so a made-up id can't break the name apart. */
export const safeId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

export const dailyField = (entityType: string, entityId: string, date: string, column: DailyColumn) => `d|${entityType}|${entityId}|${date}|${column}`;
export const jobField = (jobId: string, column: JobColumn) => `j|${jobId}|${column}`;

/** Add 1 to each counter. False when it could not be buffered (no Redis, or Redis failed): write to the database instead. */
export async function bumpCounters(fields: string[]): Promise<boolean> {
  const c = client();
  if (!c || !fields.length) return false;
  try {
    const p = c.pipeline();
    for (const f of fields) p.hincrby(PENDING, f, 1);
    await p.exec();
    return true;
  } catch {
    return false;
  }
}

export interface QueuedPageView {
  id: string; pathname: string; referrer: string | null; source: string; device: string; browser: string | null; os: string | null;
  sessionHash: string; ipHash: string | null; createdAt: string;
}

/** Queue one page view. False when it could not be queued: write it to the database instead. */
export async function queuePageView(row: QueuedPageView): Promise<boolean> {
  const c = client();
  if (!c) return false;
  try {
    const length = await c.rpush(PAGE_VIEWS, JSON.stringify(row));
    if (length > MAX_QUEUED_PAGE_VIEWS && length % 1000 === 0) await c.ltrim(PAGE_VIEWS, -MAX_QUEUED_PAGE_VIEWS, -1);
    return true;
  } catch {
    return false;
  }
}

type DailyRow = { entityType: string; entityId: string; date: string } & Record<DailyColumn, number>;
type JobRow = { id: string } & Record<JobColumn, number>;

/** Turn the counter names back into rows. Names that don't fit (never written by us) are ignored. */
export function groupCounters(counters: Record<string, unknown>): { daily: (DailyRow & { fields: string[] })[]; jobs: (JobRow & { fields: string[] })[] } {
  const daily = new Map<string, DailyRow & { fields: string[] }>();
  const jobs = new Map<string, JobRow & { fields: string[] }>();
  for (const [field, raw] of Object.entries(counters)) {
    const n = Math.floor(Number(raw));
    const parts = field.split('|');
    if (!Number.isFinite(n) || n <= 0) continue;
    if (parts[0] === 'd' && parts.length === 5 && (DAILY_COLUMNS as readonly string[]).includes(parts[4]!) && /^\d{4}-\d{2}-\d{2}$/.test(parts[3]!)) {
      const key = parts.slice(1, 4).join('|');
      const row = daily.get(key) ?? { entityType: parts[1]!, entityId: parts[2]!, date: parts[3]!, views: 0, clicks: 0, shares: 0, directViews: 0, searchViews: 0, socialViews: 0, emailViews: 0, referralViews: 0, fields: [] };
      row[parts[4] as DailyColumn] += n;
      row.fields.push(field);
      daily.set(key, row);
    } else if (parts[0] === 'j' && parts.length === 3 && (JOB_COLUMNS as readonly string[]).includes(parts[2]!)) {
      const row = jobs.get(parts[1]!) ?? { id: parts[1]!, viewsCount: 0, clicksCount: 0, savedCount: 0, fields: [] };
      row[parts[2] as JobColumn] += n;
      row.fields.push(field);
      jobs.set(parts[1]!, row);
    }
  }
  return { daily: [...daily.values()], jobs: [...jobs.values()] };
}

const CHUNK = 500;

async function saveDaily(rows: DailyRow[]) {
  const col = <K extends keyof DailyRow>(k: K) => rows.map((r) => r[k]);
  await prisma.$executeRaw`
    INSERT INTO "AnalyticsDaily" (id, "entityType", "entityId", date, views, clicks, shares,
      "directViews", "searchViews", "socialViews", "emailViews", "referralViews", "createdAt", "updatedAt")
    SELECT gen_random_uuid()::text, x.t, x.i, x.d::date, x.v, x.c, x.s, x.dv, x.sv, x.so, x.ev, x.rv, NOW(), NOW()
    FROM unnest(${col('entityType')}::text[], ${col('entityId')}::text[], ${col('date')}::text[], ${col('views')}::int[], ${col('clicks')}::int[], ${col('shares')}::int[],
      ${col('directViews')}::int[], ${col('searchViews')}::int[], ${col('socialViews')}::int[], ${col('emailViews')}::int[], ${col('referralViews')}::int[])
      AS x(t, i, d, v, c, s, dv, sv, so, ev, rv)
    ON CONFLICT ("entityType", "entityId", date) DO UPDATE SET
      views = "AnalyticsDaily".views + EXCLUDED.views,
      clicks = "AnalyticsDaily".clicks + EXCLUDED.clicks,
      shares = "AnalyticsDaily".shares + EXCLUDED.shares,
      "directViews" = "AnalyticsDaily"."directViews" + EXCLUDED."directViews",
      "searchViews" = "AnalyticsDaily"."searchViews" + EXCLUDED."searchViews",
      "socialViews" = "AnalyticsDaily"."socialViews" + EXCLUDED."socialViews",
      "emailViews" = "AnalyticsDaily"."emailViews" + EXCLUDED."emailViews",
      "referralViews" = "AnalyticsDaily"."referralViews" + EXCLUDED."referralViews",
      "updatedAt" = NOW()
  `;
}

async function saveJobs(rows: JobRow[]) {
  await prisma.$executeRaw`
    UPDATE "JobBoardListing" j
    SET "viewsCount" = j."viewsCount" + x.v, "clicksCount" = j."clicksCount" + x.c, "savedCount" = j."savedCount" + x.s
    FROM unnest(${rows.map((r) => r.id)}::text[], ${rows.map((r) => r.viewsCount)}::int[], ${rows.map((r) => r.clicksCount)}::int[], ${rows.map((r) => r.savedCount)}::int[]) AS x(id, v, c, s)
    WHERE j.id = x.id
  `;
}

/**
 * Move the buffered counts and queued page views into the database. Safe to run again at any time, and safe to
 * run twice at once is not needed: it is called by one scheduled job.
 */
export async function flushCounters(opts: { maxPageViews?: number } = {}): Promise<{ counters: number; dailyRows: number; jobs: number; pageViews: number }> {
  const out = { counters: 0, dailyRows: 0, jobs: 0, pageViews: 0 };
  const c = client();
  if (!c) return out;

  // Counters: set the current totals aside under another name (new views start a fresh set), save them, then
  // remove what was saved. A set left over from a run that failed is saved first.
  if (!(await c.exists(SAVING))) await c.rename(PENDING, SAVING).catch(() => null);
  const counters = (await c.hgetall<Record<string, unknown>>(SAVING)) ?? {};
  out.counters = Object.keys(counters).length;
  if (out.counters) {
    const { daily, jobs } = groupCounters(counters);
    for (let i = 0; i < daily.length; i += CHUNK) {
      const chunk = daily.slice(i, i + CHUNK);
      await saveDaily(chunk);
      // Removed as soon as saved, so a later failure can never count these twice.
      await c.hdel(SAVING, ...chunk.flatMap((r) => r.fields));
      out.dailyRows += chunk.length;
    }
    for (let i = 0; i < jobs.length; i += CHUNK) {
      const chunk = jobs.slice(i, i + CHUNK);
      await saveJobs(chunk);
      await c.hdel(SAVING, ...chunk.flatMap((r) => r.fields));
      out.jobs += chunk.length;
    }
    await c.del(SAVING);
  }

  // Page views: oldest first, 1,000 at a time. Each has its own id, so saving the same ones twice changes nothing.
  const max = opts.maxPageViews ?? 50_000;
  while (out.pageViews < max) {
    const raw = await c.lrange<string | QueuedPageView>(PAGE_VIEWS, 0, 999);
    if (!raw.length) break;
    const rows = raw.map((r) => (typeof r === 'string' ? safeParse(r) : r)).filter((r): r is QueuedPageView => !!r && typeof r.id === 'string' && typeof r.pathname === 'string');
    if (rows.length) {
      await prisma.pageView.createMany({
        data: rows.map((r) => ({
          id: r.id, pathname: r.pathname.slice(0, 500), referrer: r.referrer, source: r.source, device: r.device, browser: r.browser, os: r.os,
          sessionHash: r.sessionHash, ipHash: r.ipHash, userAgent: null, bounced: false, createdAt: new Date(r.createdAt),
        })),
        skipDuplicates: true,
      });
    }
    await c.ltrim(PAGE_VIEWS, raw.length, -1);
    out.pageViews += rows.length;
    if (raw.length < 1000) break;
  }
  return out;
}

function safeParse(text: string): QueuedPageView | null {
  try { return JSON.parse(text) as QueuedPageView; } catch { return null; }
}
