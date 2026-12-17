import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * The profile address field says "available" or "taken" while the founder types (16 December 2026).
 * Before, they only found out on Save.
 */
describe('live check of a profile address', () => {
  const route = src('app/api/founder/public-profile/handle/route.ts');
  const save = src('app/api/founder/public-profile/route.ts');
  const lib = src('lib/founder/assign-handle.ts');
  const editor = src('components/founder/PublicProfileEditor.tsx');

  it('is for signed-in founders only and is rate limited', () => {
    expect(route).toContain('const guard = await founderApi();');
    expect(route).toContain('tooMany(apiRateLimit, `founder-handle-check:${userId}`)');
  });

  it('answers yes or no, and never who has the address', () => {
    expect(route).toContain('available: !taken');
    expect(route).not.toMatch(/founderId|email|name:/);
  });

  it('uses the very same "taken" rule as Save, old addresses included', () => {
    expect(route).toContain('await handleIsTaken(handle, userId)');
    expect(save).toContain('if (await handleIsTaken(handle, userId)) {');
    expect(lib).toContain('prisma.founderHandleHistory.findUnique({ where: { handle }');
    // Their own current or old address is not "taken".
    expect(lib).toContain('NOT: { id: founderId }');
    expect(lib).toContain('kept.founderId !== founderId');
  });

  it('refuses a badly formed or reserved address without touching the database', () => {
    expect(route.indexOf('handleProblem(handle)')).toBeLessThan(route.indexOf('handleIsTaken(handle, userId)'));
  });

  it('the field waits for a pause in typing, skips their own address, and blocks Save when taken', () => {
    expect(editor).toContain('}, 450);');
    expect(editor).toContain('handle === savedHandle) return;');
    expect(editor).toContain("if (availNow === 'taken') { setError('That profile address is taken. Try another.')");
    expect(editor).toContain('is available. Your old address will keep working.');
  });

  it('a late answer for an address they have since changed is ignored', () => {
    expect(editor).toContain('avail.handle === handle ? avail.state : null');
    expect(editor).toContain('return () => { off = true; clearTimeout(timer); };');
  });
});

describe('a lighter profile address field', () => {
  const editor = src('components/founder/PublicProfileEditor.tsx');

  it('the box holds only the part the founder chooses; the full link is shown under it', () => {
    // No long prefix inside the box (it squeezed the typing space on a phone).
    expect(editor).not.toContain('select-none">udyaibase.com/founders/</span>');
    expect(editor).toContain('id="pp-handle-link"');
    expect(editor).toContain("udyaibase.com/founders/<span className=\"font-medium text-gray-900 dark:text-white\">{handle || 'your-name'}</span>");
  });

  it('offers "Copy link" only for the saved address of a live page, so a copied link always opens', () => {
    expect(editor).toContain('{live && handle && handle === savedHandle && (');
    expect(editor).toContain('navigator.clipboard.writeText(`https://udyaibase.com${founderPath(savedHandle)}`)');
  });
});
