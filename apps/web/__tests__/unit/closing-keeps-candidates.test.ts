import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const db = vi.hoisted(() => ({
  jobBoardApplication: { count: vi.fn(async () => 0), findMany: vi.fn(), updateMany: vi.fn() },
  jobBoardListing: { findUnique: vi.fn(), findMany: vi.fn(async () => [] as any[]) },
}));
const note = vi.hoisted(() => vi.fn(async () => {}));
const move = vi.hoisted(() => vi.fn());

vi.mock('@udyaibase/database', () => ({ prisma: db }));
vi.mock('@/lib/employer/notify', () => ({ notifyEmployer: note }));
vi.mock('@/lib/employer/pipeline', () => ({ moveApplications: move }));
vi.mock('@/lib/employer/applications', () => ({ employerContext: vi.fn() }));

import { CLOSED_REMINDER_DAYS, remindClosedJobsWaiting, tellTeamJobExpired } from '@/lib/employer/closing';

const ROOT = join(__dirname, '../..');
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8');

beforeEach(() => vi.clearAllMocks());

/**
 * Closing a job stops new applications; it is not a decision about the people who applied. A job once reached its
 * closing date overnight and all 947 waiting applicants were rejected and emailed before anyone reviewed them.
 */
describe('closing a job keeps the people who applied', () => {
  it('the nightly run closes expired jobs without rejecting or emailing candidates', () => {
    const cron = src('app/api/admin/data-retention/route.ts');
    expect(cron).not.toContain('notifyClosedJob');
    expect(cron).toContain('tellTeamJobExpired(l.id)');
    expect(cron).toContain('remindClosedJobsWaiting(now)');
  });

  it('closing or deleting by hand tells candidates only when the team asks for it', () => {
    expect(src('app/api/employer/jobs/[id]/status/route.ts')).toContain('if (body.notifyCandidates === true)');
    expect(src('app/api/employer/jobs/[id]/route.ts')).toContain("searchParams.get('notify') === '1'");
    const menu = src('components/employer/jobs/JobRowActions.tsx');
    expect(menu).toContain('const [notify, setNotify] = useState(false);');
    expect(menu).not.toContain('setNotify(true)');
  });

  it('an expired job tells the team how many are waiting, and touches no application', async () => {
    db.jobBoardListing.findUnique.mockResolvedValueOnce({ title: 'ML Engineer', employerId: 'emp1', isGeneral: false });
    db.jobBoardApplication.count.mockResolvedValueOnce(947);
    expect(await tellTeamJobExpired('job1')).toBe(true);
    const [employerId, n] = note.mock.calls[0] as any[];
    expect(employerId).toBe('emp1');
    expect(n.message).toContain('947 candidates are still waiting');
    expect(n.message).toContain('nothing was sent to them');
    expect(n.link).toBe('/employer/applications?job=job1');
    expect(move).not.toHaveBeenCalled();
    expect(db.jobBoardApplication.updateMany).not.toHaveBeenCalled();
  });

  it('the general application is never reported as expired', async () => {
    db.jobBoardListing.findUnique.mockResolvedValueOnce({ title: 'General', employerId: 'emp1', isGeneral: true });
    expect(await tellTeamJobExpired('gen')).toBe(false);
    expect(note).not.toHaveBeenCalled();
  });

  it(`reminds the team once, ${CLOSED_REMINDER_DAYS} days after closing, only when people are still waiting`, async () => {
    const now = new Date('2026-12-15T20:30:00Z');
    db.jobBoardListing.findMany.mockResolvedValueOnce([
      { id: 'a', title: 'Has waiting', employerId: 'emp1' },
      { id: 'b', title: 'All decided', employerId: 'emp1' },
    ]);
    db.jobBoardApplication.count.mockResolvedValueOnce(12).mockResolvedValueOnce(0);
    expect(await remindClosedJobsWaiting(now)).toBe(1);
    const where = (db.jobBoardListing.findMany.mock.calls[0] as any[])[0].where;
    const day = 86_400_000;
    expect(where.closedAt.lte.getTime()).toBe(now.getTime() - CLOSED_REMINDER_DAYS * day);
    expect(where.closedAt.gt.getTime()).toBe(now.getTime() - (CLOSED_REMINDER_DAYS + 1) * day);
    expect(where).toMatchObject({ status: 'CLOSED', isGeneral: false, deletedAt: null });
    expect((note.mock.calls[0] as any[])[1].title).toContain('12 candidates are still waiting');
    expect(move).not.toHaveBeenCalled();
  });
});

describe('moving a big group back', () => {
  it('a board column can be selected whole, and big moves are sent in parts under one batch key', () => {
    const board = src('components/employer/pipeline/PipelineBoard.tsx');
    expect(board).toContain('const MOVE_CHUNK = 50;');
    expect(board).toContain('`Select all ${list.length} in ${col.label}`');
    expect(board).toMatch(/for \(let i = 0; i < req\.ids\.length; i \+= MOVE_CHUNK\)/);
    // Every part reuses the same key, so a retried part never moves or emails anyone twice.
    expect(board.match(/const batchKey = crypto\.randomUUID\(\);/g)?.length).toBe(1);
  });
});
