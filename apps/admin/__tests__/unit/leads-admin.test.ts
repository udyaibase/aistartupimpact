import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { sectionRoles } from '@/lib/section-access';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const actions = src('app/(dashboard)/leads/actions.ts');
const page = src('app/(dashboard)/leads/page.tsx');

/** The admin Leads section (16 December 2026): who may read it, and that reading and exporting are on record. */
describe('admin leads', () => {
  it('is open only to the two senior roles', () => {
    expect(sectionRoles('/leads')).toEqual(['SUPER_ADMIN', 'EDITOR_IN_CHIEF']);
  });

  it('every action checks the role first', () => {
    const fns = actions.split('export async function ').slice(1);
    expect(fns.length).toBe(3);
    for (const fn of fns) expect(fn.slice(0, 400), fn.slice(0, 30)).toContain('await requireActionAuth(ROLES)');
  });

  it('reading the list, changing a lead and exporting are each put in the audit log', () => {
    expect(actions).toContain("action: 'VIEW', resourceType: 'LEAD'");
    expect(actions).toContain("action: 'UPDATE', resourceType: 'LEAD'");
    expect(actions).toContain("action: 'EXPORT', resourceType: 'LEAD'");
    // The export is recorded before the file is made.
    expect(page.indexOf('recordLeadExportAction(')).toBeLessThan(page.indexOf('new Blob('));
  });

  it('the audit log keeps no personal details of the lead', () => {
    expect(actions).not.toMatch(/after: \{[^}]*(email|phone|name)[^}]*\}/);
  });

  it('only known statuses are saved, and the note has a limit', () => {
    expect(actions).toContain('(LEAD_STATUSES as readonly string[]).includes(input?.status)');
    expect(actions).toContain('staffNote.length > LEAD_LIMITS.note');
  });

  it('a spreadsheet cannot be tricked by a typed formula in the export', () => {
    expect(page).toContain("if (/^[=+\\-@\\t\\r]/.test(t)) t = `'${t}`;");
  });

  it('web addresses the sender typed open in a new tab without passing the admin address along', () => {
    expect(page).toContain('rel="noopener noreferrer nofollow"');
    expect(page).toContain('typed by the sender, not checked by us');
  });

  it('is in the menu and in the "needs attention" list', () => {
    expect(src('components/nav/nav-config.ts')).toContain("{ label: 'Leads', href: '/leads'");
    expect(src('lib/attention.ts')).toContain("'/leads': () => prisma.lead.count({ where: { status: 'NEW' } })");
    expect(src('lib/attention-queues.ts')).toContain("href: '/leads'");
  });
});
