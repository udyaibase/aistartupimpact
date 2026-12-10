import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { AUDIT_SOURCES, AUDIT_SOURCE_HELP, AUDIT_SOURCE_LABEL, STAFF_AUDIT_RETENTION_DAYS, WEB_USER_ACTIVITIES, describeAuditFilter, emailFingerprint, exportRecordText, integritySentence, sanitizeAuditFilter } from '@udyaibase/utils/audit-trail';
import { sectionRoles } from '@/lib/section-access';

const root = join(__dirname, '..', '..');
const src = (p: string) => readFileSync(join(root, p), 'utf8');
const repo = (p: string) => readFileSync(join(root, '..', '..', p), 'utf8');

describe('audit trail filter', () => {
  it('keeps only known logs, real dates and a short search', () => {
    const f = sanitizeAuditFilter({ sources: ['STAFF', 'NOPE', 'EMAIL', 'STAFF'], q: `  ${'x'.repeat(300)}  `, from: '2026-12-01', to: 'yesterday' });
    expect(f.sources).toEqual(['STAFF', 'EMAIL']);
    expect(f.q).toHaveLength(120);
    expect(f.from).toBe('2026-12-01');
    expect(f.to).toBeNull();
  });
  it('falls back to every log when given nothing usable', () => {
    for (const raw of [null, undefined, 'x', 7, {}, { sources: 'STAFF' }, { sources: [] }]) expect(sanitizeAuditFilter(raw).sources).toEqual([...AUDIT_SOURCES]);
  });
  it('describes a filter in words', () => {
    expect(describeAuditFilter(sanitizeAuditFilter({}))).toBe('All logs; all dates');
    expect(describeAuditFilter(sanitizeAuditFilter({ sources: ['EMAIL'], q: 'a@b.co', from: '2026-01-01' }))).toBe('Emails sent; 2026-01-01 to today; matching "a@b.co"');
  });
  it('every log has a label and an explanation', () => {
    for (const s of AUDIT_SOURCES) { expect(AUDIT_SOURCE_LABEL[s]).toBeTruthy(); expect(AUDIT_SOURCE_HELP[s]).toBeTruthy(); }
  });
});

describe('integrity wording and export record', () => {
  const ok = { ok: true, entries: 1200, firstSeq: 5, lastSeq: 1204, headHash: 'abc', broken: [] };
  it('says plainly whether the log is intact', () => {
    expect(integritySentence(ok)).toContain('are intact');
    expect(integritySentence({ ...ok, ok: false, broken: [17, 18] })).toContain('first at no. 17');
    expect(integritySentence({ ok: true, entries: 0, firstSeq: null, lastSeq: null, headHash: null, broken: [] })).toContain('no entries yet');
  });
  it('the export record names the file, its fingerprint, who made it and what it covers', () => {
    const text = exportRecordText({ producedBy: 'admin@example.test', producedAt: new Date('2026-12-10T10:00:00Z'), filter: sanitizeAuditFilter({ q: 'person@example.test' }), rows: 42, capped: false, fileName: 'x.csv', sha256: 'f'.repeat(64), integrity: ok });
    for (const part of ['File: x.csv', `SHA-256 of the file: ${'f'.repeat(64)}`, 'Rows: 42', 'Produced by: admin@example.test', '2026-12-10T10:00:00.000Z', 'matching "person@example.test"', 'Latest entry: no. 1204, hash abc']) expect(text).toContain(part);
    expect(text).not.toMatch(/\n\n\n/);
  });
});

describe('audit log screen and its rules', () => {
  it('only super admins can open it, and every action checks that', () => {
    expect(sectionRoles('/audit-log')).toEqual(['SUPER_ADMIN']);
    const actions = src('app/(dashboard)/audit-log/actions.ts');
    const exported = actions.match(/export async function \w+/g) ?? [];
    expect(exported.length).toBe(6);
    expect(actions.match(/requireActionAuth\(ROLES\)/g)?.length).toBe(6);
  });
  it('searches and exports are themselves recorded, the export with its fingerprint', () => {
    const actions = src('app/(dashboard)/audit-log/actions.ts');
    expect(actions).toContain("action: 'VIEW', resourceType: 'AUDIT_TRAIL'");
    expect(actions).toMatch(/action: 'EXPORT', resourceType: 'AUDIT_TRAIL', after: \{ file: fileName, sha256/);
    expect(actions).toContain("resourceType: 'LEGAL_HOLD'");
  });
  it('the combined query passes every value as a parameter', () => {
    const lib = src('lib/audit-trail.ts');
    expect(lib).not.toMatch(/queryRawUnsafe|executeRawUnsafe/);
    expect(lib).toContain('Prisma.sql`(t.actor ILIKE ${like}');
    for (const table of ['AuditLog', 'WebUserActivityLog', 'FounderActivityLog', 'WorkspaceActivityLog', 'StartupVerificationLog', 'JobBoardApplicationEvent', 'TeamActivityLog',
      'ContentActivityLog', 'WebUserSession', 'FounderSession', 'EventOrganizerSession', 'UnifiedSession', 'EmailLog', 'NewsletterSubscriber', 'NewsletterUnsubscribe', 'PrivacyRequest',
      'AdvPayment', 'JobBoardPayment', 'OrganizerPayment', 'EventRegistration', 'StartupOwnershipTransfer', 'OrganizerOwnershipTransfer', 'WorkspaceLinkLog', 'ListingVersion',
      'ArticleVersion', 'ContentReport', 'FounderContentReport']) expect(lib).toContain(`"${table}"`);
    expect(lib).toContain('FROM consent_logs');
    expect(lib).toContain('AS t(id, at, source, actor, action, target, detail, ip, ref)');
  });
  it('staff entries are chained and locked by the database, not the app', () => {
    const sql = repo('packages/database/prisma/migrations/20261211090000_audit_trail/migration.sql');
    expect(sql).toContain('BEFORE INSERT ON "AuditLog"');
    expect(sql).toContain('BEFORE UPDATE ON "AuditLog"');
    expect(sql).toContain('pg_advisory_xact_lock');
    expect(sql).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM/);
  });
  it('staff sign-ins, blocked sign-ins and two-step results go on the log', () => {
    const auth = src('lib/auth.ts');
    expect(auth.match(/action: "LOGIN_BLOCKED"/g)?.length).toBe(2);
    expect(auth).toContain('action: "LOGIN", resourceType: "STAFF_SESSION"');
    const twoStep = src('app/api/admin/verify-2fa/route.ts');
    expect(twoStep.match(/await record\(user\.id, (true|false)/g)?.length).toBe(4);
  });
  it('a failed log write is retried once', () => {
    expect(src('lib/audit-log.ts')).toContain('try { await write(); } catch { await write(); }');
  });
  it('featuring, tool content, the founders list and uploads are logged', () => {
    expect(src('app/(dashboard)/startups-dir/startup-featured-actions.ts').match(/await logAuditEvent\(/g)?.length).toBe(3);
    expect(src('app/(dashboard)/tools-dir/tool-featured-actions.ts').match(/await logAuditEvent\(/g)?.length).toBe(3);
    expect(src('app/(dashboard)/tools-dir/tool-content-actions.ts').match(/await logAuditEvent\(/g)?.length).toBe(4);
    expect(src('app/(dashboard)/founders/actions.ts')).toContain("logPersonalDataView('Founders list')");
    expect(src('app/api/media/upload/route.ts')).toContain("action: 'UPLOAD', resourceType: 'MEDIA'");
  });
});

describe('retention and legal holds', () => {
  const job = repo('apps/web/app/api/admin/data-retention/route.ts');
  it('staff audit entries are kept three years', () => {
    expect(STAFF_AUDIT_RETENTION_DAYS).toBe(1095);
    expect(job).toContain('STAFF_AUDIT_RETENTION_DAYS * 864e5');
  });
  it('a legal hold pauses every log deletion, and a failed check counts as a hold', () => {
    expect(job).toContain('.catch(() => true)');
    for (const part of ['prisma.emailLog.deleteMany', 'prisma.auditLog.deleteMany', 'prisma.founderActivityLog.deleteMany', 'prisma.workspaceActivityLog.deleteMany', 'prisma.webUserSession.deleteMany']) {
      const at = job.indexOf(part);
      const guard = job.lastIndexOf('if (!holdActive)', at);
      expect(at).toBeGreaterThan(0);
      expect(guard).toBeGreaterThan(0);
      expect(at - guard).toBeLessThan(2600);
    }
    expect(job).toMatch(/if \(!holdActive\) results\.verificationLogsDeleted/);
    expect(job).toMatch(/if \(!holdActive\) results\.verificationLogIpsCleared/);
  });
  it('the privacy policy states both', () => {
    const policy = repo('apps/web/app/(public)/privacy/page.tsx');
    expect(policy).toContain('kept for 3 years');
    expect(policy).toContain('Legal holds:');
  });
});

describe('website account activity', () => {
  const web = (p: string) => repo(`apps/web/${p}`);
  it('an email fingerprint is stable, keyed, and never the address', () => {
    const hmac = (key: string) => (t: string) => `${t}:${key}`.split('').reverse().join('').padEnd(40, 'x');
    const a = emailFingerprint(' Person@Example.test ', hmac('k1'));
    expect(a).toBe(emailFingerprint('person@example.test', hmac('k1')));
    expect(a).not.toBe(emailFingerprint('person@example.test', hmac('k2')));
    expect(a).toHaveLength(32);
    expect(emailFingerprint('not an email', hmac('k1'))).toBeNull();
  });
  it('both apps build the fingerprint from the same key', () => {
    const key = "process.env.AUDIT_HASH_SECRET || process.env.INTERNAL_API_SECRET";
    expect(web('lib/user-activity.ts')).toContain(key);
    expect(src('lib/audit-trail.ts')).toContain(key);
  });
  it('the log stores a fingerprint, not the email, and has no link to the account row', () => {
    const helper = web('lib/user-activity.ts');
    expect(helper).toContain('emailHash: auditEmailHash(who.email)');
    expect(helper).not.toMatch(/email: who\.email/);
    const model = repo('packages/database/prisma/schema.prisma').split('model WebUserActivityLog {')[1].split('}')[0];
    expect(model).not.toContain('@relation');
  });
  it('each account action is recorded', () => {
    const expected: [string, string][] = [
      ['app/api/user/auth/signup/route.ts', 'signed_up'], ['app/api/user/auth/login/route.ts', 'signed_in'], ['app/api/user/auth/login/route.ts', 'sign_in_failed'],
      ['app/api/user/auth/email-code/route.ts', 'signed_in'], ['app/api/user/auth/google/callback/route.ts', 'signed_in'], ['app/api/user/auth/verify-2fa/route.ts', 'two_step_failed'],
      ['app/api/user/auth/logout/route.ts', 'signed_out'], ['app/api/user/profile/password/route.ts', 'password_changed'], ['app/api/user/change-email/route.ts', 'email_change_requested'],
      ['app/api/verify-email-change/route.ts', 'email_changed'], ['app/api/user/2fa-setup/route.ts', 'two_step_enabled'], ['app/api/user/2fa-disable/route.ts', 'two_step_disabled'],
      ['app/api/user/accept-terms/route.ts', 'terms_accepted'], ['app/api/user/export-data/route.ts', 'data_downloaded'], ['app/api/user/sessions/route.ts', 'session_ended'],
      ['app/api/user/delete-account/route.ts', 'account_deleted'],
    ];
    for (const [file, action] of expected) {
      expect(WEB_USER_ACTIVITIES).toContain(action);
      expect(web(file), `${file} records ${action}`).toContain(`'${action}'`);
    }
  });
  it('the deletion record is written after the account row is gone', () => {
    const route = web('app/api/user/delete-account/route.ts');
    expect(route.indexOf("'account_deleted'")).toBeGreaterThan(route.indexOf('prisma.webUser.deleteMany'));
    expect(route).toContain("requestedBy: 'the account holder'");
  });
  it('activity goes after a year; the deletion record stays three, without its IP address', () => {
    const job = web('app/api/admin/data-retention/route.ts');
    expect(job).toContain("{ action: { not: 'account_deleted' }, createdAt: { lt: activityCutoff } }");
    expect(job).toContain("where: { action: 'account_deleted', createdAt: { lt: activityCutoff }");
    const policy = web('app/(public)/privacy/page.tsx');
    expect(policy).toContain('Record of account deletion:');
    expect(policy).toContain('Account activity:');
  });
});

describe('daily check and remaining gaps', () => {
  it('the daily job checks the log before deleting anything, saves a checkpoint and emails on failure', () => {
    const job = repo('apps/web/app/api/admin/data-retention/route.ts');
    expect(job).toContain('saveAuditCheckpoint(prisma)');
    expect(job.indexOf('saveAuditCheckpoint(prisma)')).toBeLessThan(job.indexOf('prisma.emailLog.deleteMany'));
    expect(job).toContain("type: 'audit_integrity_alert'");
    const check = repo('packages/database/audit-integrity.ts');
    expect(check).toContain('The newest entries were removed.');
    expect(check).toContain("where: { ok: true, lastSeq: { not: null } }");
  });
  it('a sign-in attempt by someone who is not staff is recorded', () => {
    expect(src('lib/auth.ts')).toMatch(/noActor: true, action: "LOGIN_FAILED"/);
    expect(src('lib/audit-log.ts')).toContain('if (!userId && !entry.noActor)');
    expect(repo('packages/database/prisma/migrations/20261212090000_audit_trail_complete/migration.sql')).toContain('ALTER COLUMN "userId" DROP NOT NULL');
  });
  it('staff views say whose record was opened or what was searched for', () => {
    expect(src('app/api/admin/people/[id]/route.ts')).toContain("logPersonalDataView('Person record', params.id)");
    expect(src('app/api/admin/people/route.ts')).toContain('People list: search for');
    expect(src('app/(dashboard)/subscribers/actions.ts')).toContain('Newsletter subscribers: search for');
  });
  it('the second migration removes nothing', () => {
    expect(repo('packages/database/prisma/migrations/20261212090000_audit_trail_complete/migration.sql')).not.toMatch(/DROP TABLE|DROP COLUMN|DELETE FROM/);
  });
});
