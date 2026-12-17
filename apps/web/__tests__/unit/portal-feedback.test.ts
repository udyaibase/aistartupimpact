import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  FEEDBACK_MESSAGE_MAX, FEEDBACK_OPEN_STATUSES, FEEDBACK_STATUSES, FEEDBACK_STATUS_FOR_SENDER, FEEDBACK_STATUS_LABEL,
  cleanFromPath, feedbackReference, validateFeedback,
} from '@udyaibase/utils/portal-feedback';

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const adminSrc = (p: string) => readFileSync(join(process.cwd(), '../admin', p), 'utf8');

describe('portal feedback: what can be sent', () => {
  const good = { kind: 'FEATURE', message: 'Please add a way to export applicants.', rating: 4, canContact: true, fromPath: '/employer/jobs' };

  it('accepts a complete message and cleans it', () => {
    const r = validateFeedback({ ...good, message: `  ${good.message}\r\nSecond line\u0007  ` }, 'EMPLOYER');
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.message).toBe(`${good.message}\nSecond line`);
      expect(r.data).toMatchObject({ kind: 'FEATURE', rating: 4, canContact: true, fromPath: '/employer/jobs' });
    }
  });

  it('refuses an unknown kind, a short or over-long message and a rating outside 1 to 5', () => {
    expect(validateFeedback({ ...good, kind: 'SPAM' }, 'FOUNDER').ok).toBe(false);
    expect(validateFeedback({ ...good, message: 'too short' }, 'FOUNDER').ok).toBe(false);
    expect(validateFeedback({ ...good, message: 'x'.repeat(FEEDBACK_MESSAGE_MAX + 1) }, 'FOUNDER').ok).toBe(false);
    for (const rating of [0, 6, 2.5, 'five']) expect(validateFeedback({ ...good, rating }, 'FOUNDER').ok, String(rating)).toBe(false);
    expect(validateFeedback({ ...good, message: 12345 }, 'FOUNDER').ok).toBe(false);
  });

  it('treats the rating and the contact tick as optional', () => {
    const r = validateFeedback({ kind: 'PRAISE', message: 'The dashboard is clear and quick.' }, 'ORGANIZER');
    expect(r.ok && r.data.rating).toBe(null);
    expect(r.ok && r.data.canContact).toBe(true);
    const no = validateFeedback({ ...good, canContact: false, rating: '' }, 'FOUNDER');
    expect(no.ok && no.data.canContact).toBe(false);
    expect(no.ok && no.data.rating).toBe(null);
  });

  it('keeps only a page inside the same portal as where the person was', () => {
    expect(cleanFromPath('/founder/startups?tab=1#x', 'FOUNDER')).toBe('/founder/startups');
    expect(cleanFromPath('/employer/jobs', 'FOUNDER')).toBe(null);
    expect(cleanFromPath('https://evil.example/founder/x', 'FOUNDER')).toBe(null);
    expect(cleanFromPath('/founder/../admin', 'FOUNDER')).toBe(null);
    expect(cleanFromPath('/founder/feedback', 'FOUNDER')).toBe(null);
    expect(cleanFromPath(42, 'FOUNDER')).toBe(null);
  });

  it('gives every status a name for the team and for the sender', () => {
    for (const s of FEEDBACK_STATUSES) {
      expect(FEEDBACK_STATUS_LABEL[s]).toBeTruthy();
      expect(FEEDBACK_STATUS_FOR_SENDER[s]).toBeTruthy();
    }
    expect(FEEDBACK_OPEN_STATUSES).toEqual(['NEW', 'REVIEWING']);
    expect(feedbackReference('0a1b2c3d-4e5f-6789-abcd-ef0123456789')).toBe('FB-0A1B2C3D');
  });
});

describe('portal feedback: who can send and read it', () => {
  it('every portal route checks the sign-in before reading or saving', () => {
    const founder = src('app/api/founder/feedback/route.ts');
    expect(founder.match(/await founderApi\(\)/g)).toHaveLength(2);
    const employer = src('app/api/employer/feedback/route.ts');
    expect(employer.match(/await employerApi\(\)/g)).toHaveLength(2);
    const organizer = src('app/api/organizer/feedback/route.ts');
    expect(organizer.match(/await getOrganizerSession\(\)/g)).toHaveLength(2);
    expect(organizer.match(/if \(!session\) return signedOut\(\)/g)).toHaveLength(2);
  });

  it('the list is the account\'s own and never carries the team note or who replied', () => {
    const lib = src('lib/portal-feedback.ts');
    expect(lib).toContain('where: { portal, accountId: sender.id }');
    const select = lib.slice(lib.indexOf('select: {'), lib.indexOf('}', lib.indexOf('select: {')));
    expect(select).not.toContain('staffNote');
    expect(select).not.toContain('repliedByEmail');
    expect(select).not.toContain('accountEmail');
  });

  it('the sender is taken from the session, never from what the browser sent', () => {
    const lib = src('lib/portal-feedback.ts');
    expect(lib).toContain('accountId: sender.id');
    expect(lib).not.toMatch(/body\.(accountId|accountEmail|portal)/);
    expect(lib).toContain('FEEDBACK_DAILY_LIMIT');
  });

  it('the admin actions are limited to the section\'s roles and leave an audit entry', () => {
    const actions = adminSrc('app/(dashboard)/feedback/actions.ts');
    expect(actions.match(/await requireActionAuth\(ROLES\)/g)).toHaveLength(2);
    expect(actions).toContain("sectionRoles('/feedback')");
    expect(actions.match(/logAuditEvent\(/g)).toHaveLength(2);
    expect(adminSrc('lib/section-access.ts')).toContain("'/feedback': ['SUPER_ADMIN', 'EDITOR_IN_CHIEF']");
  });
});
