import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  siteSetting: { findUnique: vi.fn(async (..._a: any[]): Promise<any> => null), upsert: vi.fn(async (..._a: any[]): Promise<any> => ({})) },
  jobAlertSubscription: { findMany: vi.fn(async (..._a: any[]): Promise<any> => []), updateMany: vi.fn(async (..._a: any[]): Promise<any> => ({ count: 1 })) },
  jobBoardListing: { findMany: vi.fn(async (..._a: any[]): Promise<any> => []) },
}));
const batch = vi.hoisted(() => vi.fn(async (items: any[], _o?: any) => items.map(() => ({ success: true }))));

vi.mock('@udyaibase/database', () => ({ prisma: db }));
vi.mock('@/lib/email/send', () => ({ sendEmailBatch: batch, sendEmail: vi.fn(), sendEmailFireAndForget: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: async () => ({ success: true }) }));
vi.mock('@/lib/event-rate-limit', () => ({ careersConfirmPerEmailRateLimit: {} }));
process.env.EMPLOYER_JWT_SECRET ||= 'test-employer-secret-min-32-characters-long';

import { runJobAlerts } from '@/lib/jobs/job-alerts';
import { announceToFollowers } from '@/lib/events/announce';
import { batchKey, inGroups } from '@/lib/email/bulk';

const now = new Date('2026-12-14T04:30:00Z');
const DAY = 864e5;
const alert = (i: number, over: Record<string, unknown> = {}) => ({ id: `a${i}`, email: `p${i}@x.co`, category: 'ML_ENGINEER', city: 'Pune', workType: null, lastSentAt: new Date(now.getTime() - 7 * DAY), confirmedAt: new Date('2026-11-01'), ...over });
const job = (slug: string, daysAgo: number) => ({ title: slug, slug, city: 'Pune', workType: 'ONSITE', publishedAt: new Date(now.getTime() - daysAgo * DAY), Employer: { companyName: 'Acme', isVerified: false, startupId: null, startupClaimMethod: null, Startup: null } });

beforeEach(() => {
  vi.clearAllMocks();
  db.jobAlertSubscription.findMany.mockReset().mockResolvedValue([]);
  db.jobAlertSubscription.updateMany.mockReset().mockResolvedValue({ count: 1 });
  db.jobBoardListing.findMany.mockReset().mockResolvedValue([]);
  batch.mockReset().mockImplementation(async (items: any[]) => items.map(() => ({ success: true })));
});

describe('weekly job alerts with a long list', () => {
  it('keeps reading until no alert is left, instead of stopping at a fixed number', async () => {
    const pages = [Array.from({ length: 500 }, (_, i) => alert(i)), Array.from({ length: 500 }, (_, i) => alert(500 + i)), Array.from({ length: 120 }, (_, i) => alert(1000 + i))];
    for (const p of pages) db.jobAlertSubscription.findMany.mockResolvedValueOnce(p);
    db.jobBoardListing.findMany.mockResolvedValue([job('new-job', 1)]);
    const r = await runJobAlerts(now);
    expect(r).toEqual({ alerts: 1120, sent: 1120, empty: 0, failed: 0, done: true });
    expect(batch.mock.calls.every((c) => c[0].length <= 100)).toBe(true);
  });

  it('alerts with the same filters share one search for jobs', async () => {
    db.jobAlertSubscription.findMany.mockResolvedValueOnce([...Array.from({ length: 300 }, (_, i) => alert(i)), alert(900, { city: 'Delhi' })]);
    db.jobBoardListing.findMany.mockResolvedValue([job('new-job', 1)]);
    await runJobAlerts(now);
    expect(db.jobBoardListing.findMany).toHaveBeenCalledTimes(2);
  });

  it('each alert still only gets jobs that are new for it', async () => {
    db.jobAlertSubscription.findMany.mockResolvedValueOnce([alert(1, { lastSentAt: new Date(now.getTime() - 10 * DAY) }), alert(2, { lastSentAt: new Date(now.getTime() - 7 * DAY) })]);
    db.jobBoardListing.findMany.mockResolvedValue([job('older', 8)]);
    const r = await runJobAlerts(now);
    // The job is 8 days old: new for the alert last sent 10 days ago, not for the one sent 7 days ago.
    expect(r).toMatchObject({ sent: 1, empty: 1 });
    expect(batch.mock.calls[0][0].map((m: any) => m.to)).toEqual(['p1@x.co']);
    // The shared search starts from the oldest date either alert needs.
    expect(db.jobBoardListing.findMany.mock.calls[0][0].where.publishedAt.gt).toEqual(new Date(now.getTime() - 10 * DAY));
  });

  it('an email that was not accepted puts the alert back for the next run, and is not tried again in this one', async () => {
    db.jobAlertSubscription.findMany.mockResolvedValueOnce(Array.from({ length: 500 }, (_, i) => alert(i)));
    db.jobBoardListing.findMany.mockResolvedValue([job('new-job', 1)]);
    batch.mockImplementationOnce(async (items: any[]) => items.map(() => ({ success: false })));
    const r = await runJobAlerts(now);
    expect(r).toMatchObject({ sent: 400, failed: 100, done: true });
    const restored = db.jobAlertSubscription.updateMany.mock.calls.filter((c) => c[0].data.lastSentAt?.getTime() === now.getTime() - 7 * DAY);
    expect(restored).toHaveLength(100);
    expect(db.jobAlertSubscription.findMany.mock.calls[1][0].where.id.notIn).toHaveLength(100);
  });

  it('stops when the email service refuses three batches in a row, leaving the rest due', async () => {
    db.jobAlertSubscription.findMany.mockResolvedValue(Array.from({ length: 500 }, (_, i) => alert(i)));
    db.jobBoardListing.findMany.mockResolvedValue([job('new-job', 1)]);
    batch.mockImplementation(async (items: any[]) => items.map(() => ({ success: false })));
    const r = await runJobAlerts(now);
    expect(batch).toHaveBeenCalledTimes(3);
    expect(r).toMatchObject({ sent: 0, done: false });
    // All 500 were given their old date back: the 300 refused and the 200 never tried.
    expect(db.jobAlertSubscription.updateMany.mock.calls.filter((c) => c[0].data.lastSentAt?.getTime() === now.getTime() - 7 * DAY)).toHaveLength(500);
  });

  it('stops before the time limit and says it is not done', async () => {
    db.jobAlertSubscription.findMany.mockResolvedValue(Array.from({ length: 500 }, (_, i) => alert(i)));
    const r = await runJobAlerts(now, { budgetMs: 0 });
    expect(r).toMatchObject({ alerts: 0, done: false });
    expect(db.jobAlertSubscription.updateMany).not.toHaveBeenCalled();
  });
});

describe('telling followers about a new event', () => {
  type Ev = { id: string };
  const followersOf = (n: number) => async (_e: Ev, after: string, take: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `f${String(i).padStart(6, '0')}`, email: `f${i}@x.co` })).filter((f) => f.id > after).slice(0, take);
  const base = (over: Record<string, unknown> = {}) => ({
    job: 'test-announce', fresh: async () => [{ id: 'e1' }] as Ev[], byIds: async (ids: string[]) => ids.map((id) => ({ id })) as Ev[],
    claim: vi.fn(async () => true), followers: followersOf(12_340), email: (_e: Ev, f: { email: string }) => ({ to: f.email, subject: 's', html: 'h' }), ...over,
  });

  it('emails every follower, however many there are', async () => {
    const r = await announceToFollowers(base());
    expect(r).toEqual({ events: 1, sent: 12_340, failed: 0, unfinished: 0 });
    const to = batch.mock.calls.flatMap((c) => c[0].map((m: any) => m.to));
    expect(new Set(to).size).toBe(12_340);
  });

  it('an event another run already claimed is left alone', async () => {
    const r = await announceToFollowers(base({ claim: async () => false }));
    expect(r.sent).toBe(0);
    expect(batch).not.toHaveBeenCalled();
  });

  it('near the time limit it saves its place, and the next run finishes the same event without a second claim', async () => {
    const cfg = base({ budgetMs: 0 });
    // Out of time before starting: the event is not claimed, so nothing is lost.
    expect(await announceToFollowers(cfg)).toMatchObject({ sent: 0, unfinished: 0 });
    expect(cfg.claim).not.toHaveBeenCalled();

    // A place saved by an earlier run: carry on after that follower.
    db.siteSetting.findUnique.mockResolvedValueOnce({ value: [{ eventId: 'e1', after: 'f012000' }] });
    const next = base({ fresh: async () => [] });
    const r = await announceToFollowers(next);
    expect(next.claim).not.toHaveBeenCalled();
    expect(r).toMatchObject({ events: 1, sent: 339, unfinished: 0 });
    expect(batch.mock.calls[0][0][0].to).toBe('f12001@x.co');
    // The saved place is cleared once the event is finished.
    expect(db.siteSetting.upsert.mock.calls.at(-1)![0].update.value).toEqual([]);
  });
});

describe('shared helpers', () => {
  it('runs a few at a time and keeps the order', async () => {
    let running = 0, most = 0;
    const out = await inGroups([1, 2, 3, 4, 5, 6, 7], 3, async (n) => { running++; most = Math.max(most, running); await Promise.resolve(); running--; return n * 2; });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(most).toBe(3);
  });

  it('the same batch of people gives the same key', () => {
    expect(batchKey('x', ['a', 'b'])).toBe(batchKey('x', ['a', 'b']));
    expect(batchKey('x', ['a', 'b'])).not.toBe(batchKey('x', ['b', 'a']));
  });
});
