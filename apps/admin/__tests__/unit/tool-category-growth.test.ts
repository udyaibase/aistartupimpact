import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { slugOf } from '@/lib/tool-category-growth';

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const lib = read('lib/tool-category-growth.ts');
const actions = read('app/(dashboard)/tools-dir/categories/actions.ts');

describe('tool categories: merge, split, promote', () => {
  it('makes the same links the structure uses', () => {
    expect(slugOf('Speech-to-Text & Transcription')).toBe('speech-to-text-transcription');
    expect(slugOf('  AR, VR & Spatial ')).toBe('ar-vr-spatial');
    expect(slugOf('&&&')).toBe('');
  });

  it('never deletes a category, and runs each change as one transaction', () => {
    expect(lib).not.toContain('DELETE FROM "ToolCategory"');
    expect(lib.match(/sql\.transaction\(\[/g)).toHaveLength(3);
  });

  it('merge switches the old one off and hands its links to the one that stays', () => {
    expect(lib).toContain('SET "isActive" = false, "previousSlugs" = ARRAY[]::text[] WHERE id = ${fromId}');
    expect(lib).toContain('[...(into.previousSlugs || []), from.slug, ...(from.previousSlugs || [])]');
    expect(lib).toContain('ON CONFLICT DO NOTHING');
  });

  it('refuses a new name whose link is in use or was used before', () => {
    expect(lib).toContain('WHERE slug = ${slug} OR ${slug} = ANY("previousSlugs")');
  });

  it('checks the sign-in, writes the audit entry and refreshes the public pages for all three', () => {
    for (const name of ['mergeSubcategoryAction', 'splitSubcategoryAction', 'promoteSubcategoryAction']) {
      const body = actions.slice(actions.indexOf(`export async function ${name}(`));
      expect(body.indexOf('await requireActionAuth()')).toBeLessThan(body.indexOf(`return grow('${name}'`));
      expect(body.indexOf('await requireActionAuth()')).toBeGreaterThan(-1);
    }
    expect(actions).toContain("await logAuditEvent({ action, resourceType: 'TOOL_TAXONOMY', resourceId: res.resourceId, resourceName: name, after: res.details });");
    expect(actions).toContain("await refreshPublic(['tools', 'home'], res.links.map((l) => `/tools/category/${l}`));");
  });
});
