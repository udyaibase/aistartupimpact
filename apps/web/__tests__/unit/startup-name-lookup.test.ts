import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { canLookUpName, nameKey } from '@/lib/startups/name-lookup';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * Step 1 of "Add your startup" opens with a company name lookup, then the website lookup (16 December 2026):
 * a founder whose company is already listed sees it before typing anything else.
 */
describe('what a company name is matched on', () => {
  it('ignores case, punctuation and words that only say what kind of company it is', () => {
    expect(nameKey('Krishi Mitra AI Pvt. Ltd.')).toBe('krishimitraai');
    expect(nameKey('  KRISHI-MITRA  ai ')).toBe('krishimitraai');
    expect(nameKey('Acme Technologies Private Limited')).toBe('acme');
    expect(nameKey('The Company')).toBe('thecompany');
    expect(nameKey('')).toBe('');
    expect(nameKey(null)).toBe('');
  });

  it('is only letters and digits, so it is safe inside a search pattern', () => {
    for (const nasty of ["a%b_c'; DROP TABLE x;--", '100% Real_AI', '<script>alert(1)</script>', 'x'.repeat(500)]) {
      expect(nameKey(nasty)).toMatch(/^[a-z0-9]*$/);
      expect(nameKey(nasty).length).toBeLessThanOrEqual(60);
    }
  });

  it('needs at least three characters before searching', () => {
    expect(canLookUpName('ab')).toBe(false);
    expect(canLookUpName('a b')).toBe(false);
    expect(canLookUpName('abc')).toBe(true);
    expect(canLookUpName('!!')).toBe(false);
  });
});

describe('the lookup is safe', () => {
  const action = src('app/founder/startups/actions.ts');
  const at = action.indexOf('export async function lookUpStartupNameAction');
  const body = action.slice(at, action.indexOf('export type SubmitResult'));

  it('needs a signed-in founder and is rate limited per founder', () => {
    expect(body).toContain('const session = await requireFounderAuth();');
    expect(body).toContain('await checkRateLimit(apiRateLimit, `startup-name-lookup:${session.userId}`);');
  });

  it('returns only startups that are already public, and only what their public page shows', () => {
    expect(body).toContain('WHERE "isApproved" = true AND "deletedAt" IS NULL');
    expect(body).toContain('.slice(0, NAME_LOOKUP_MAX_RESULTS)');
    expect(body).not.toMatch(/contactEmail|ownerEmail|phone|"aiUseCase"/);
    // The owner's id is used only to say "this one is yours"; it is not sent to the browser.
    expect(body).toContain('mine: r.ownerId === session.userId');
    expect(body).not.toMatch(/ownerId: r\.ownerId/);
  });
});

describe('how the form uses it', () => {
  const form = src('components/founder/StartupForm.tsx');

  it('the name comes first on step 1, then the website', () => {
    const step1 = form.slice(form.indexOf('{step === 1 && ('));
    expect(step1.indexOf('{nameBlock}')).toBeLessThan(step1.indexOf('{websiteBlock}'));
    expect(step1.indexOf('{nameBlock}')).toBeGreaterThan(0);
  });

  it('a name match is a hint with a way to claim, never a block', () => {
    expect(form).toContain('Already on Udyaibase?');
    expect(form).toContain('This is mine');
    expect(form).toContain('Not yours? Carry on.');
    expect(form).toContain('No startup with this name yet.');
    // Only the website decides a duplicate.
    expect(form).toContain("if (domain.status === 'listed' || domain.status === 'yours') found.push(");
    expect(form).not.toMatch(/nameLookup[^\n]*found\.push/);
  });
});
