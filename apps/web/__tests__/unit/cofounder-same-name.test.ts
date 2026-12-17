import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { entryLabel, founderEntries, linkableEntries, matchLinks, ownerEntry } from '@/lib/startups/founder-entries';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');
const list = (...people: [string, string?][]) => people.map(([name, role]) => ({ name, role }));

/**
 * Two founders of one startup can share a name (16 December 2026). A co-founder link is tied to the person's own
 * line in the Founders list (the name and which one of that name), never to the name text alone.
 */
describe('which person a co-founder link belongs to', () => {
  const twins = founderEntries(list(['Asha Rao', 'CEO'], ['Asha Rao', 'CTO'], ['Ravi Kumar', 'COO']));

  it('numbers people of the same name in list order, ignoring case and spacing', () => {
    expect(twins.map((e) => [e.pos, e.nameIndex])).toEqual([[0, 0], [1, 1], [2, 0]]);
    expect(founderEntries(list(['asha  rao'], ['Asha Rao'])).map((e) => e.nameIndex)).toEqual([0, 1]);
    // Empty lines are skipped but keep their place.
    expect(founderEntries([{ name: '' }, { name: 'Ravi' }]).map((e) => e.pos)).toEqual([1]);
    expect(founderEntries(null)).toEqual([]);
  });

  it('the owner’s own line is the first with their name, and a same-name co-founder can still be linked', () => {
    expect(ownerEntry(twins, 'Asha Rao')?.pos).toBe(0);
    expect(linkableEntries(twins, 'Asha Rao', []).map((e) => e.pos)).toEqual([1, 2]);
  });

  it('when the owner’s account name is not in the list, the first line is theirs (as the public page shows)', () => {
    expect(ownerEntry(twins, 'Ash')?.pos).toBe(0);
    expect(ownerEntry([], 'Asha Rao')).toBeNull();
  });

  it('two co-founders with the same name get one link each, never the same one', () => {
    const three = founderEntries(list(['Owner One'], ['Asha Rao', 'CTO'], ['Asha Rao', 'CPO']));
    const links = [{ id: 'a', name: 'Asha Rao', nameIndex: 0 }, { id: 'b', name: 'asha rao', nameIndex: 1 }];
    expect(matchLinks(three, links).map((m) => [m.link.id, m.entry?.pos])).toEqual([['a', 1], ['b', 2]]);
    expect(linkableEntries(three, 'Owner One', links)).toEqual([]);
    // With only the first linked, the second is still on offer.
    expect(linkableEntries(three, 'Owner One', [links[0]]).map((e) => e.pos)).toEqual([2]);
  });

  it('a link whose person was renamed or removed matches nobody, so the owner is told', () => {
    const renamed = founderEntries(list(['Owner One'], ['Ravi Kumaar']));
    const m = matchLinks(renamed, [{ id: 'a', name: 'Ravi Kumar', nameIndex: 0 }]);
    expect(m[0].entry).toBeNull();
    // The renamed line is free to be linked again.
    expect(linkableEntries(renamed, 'Owner One', [{ id: 'a', name: 'Ravi Kumar', nameIndex: 0 }]).map((e) => e.pos)).toEqual([1]);
  });

  it('tells same-name people apart by role in the owner’s list', () => {
    expect(entryLabel(twins[1], twins)).toBe('Asha Rao · CTO');
    expect(entryLabel(twins[2], twins)).toBe('Ravi Kumar');
    const noRole = founderEntries(list(['Asha Rao'], ['Asha Rao']));
    expect(entryLabel(noRole[1], noRole)).toBe('Asha Rao · no. 2');
  });
});

describe('where the rule is used', () => {
  const actions = src('app/founder/startups/cofounder-actions.ts');

  it('an invite picks the person by their place in the list and stores which one of that name', () => {
    expect(actions).toContain('export async function inviteCofounderAction(startupId: string, posRaw: number, toEmailRaw: string)');
    expect(actions).toContain('nameIndex: entry.nameIndex, toEmail');
  });

  it('only the owner can relink, only to a free line, and no new confirmation is asked', () => {
    expect(actions).toContain('export async function relinkCofounderAction(linkId: string, posRaw: number)');
    expect(actions).toContain('const startup = link ? await ownedStartup(link.startupId, session.userId) : null;');
    expect(actions).toContain('linkableEntries(entries, me?.name, others).find((e) => e.pos === Number(posRaw))');
  });

  it('the public page links each name by its own line', () => {
    const page = src('app/(public)/startups/[slug]/page.tsx');
    expect(page).toContain('matchLinks(founderEntries(enrichedFoundersData), linked as any[])');
    expect(page).toContain('ownerEntry(founderEntries(enrichedFoundersData), profile.name)?.pos ?? 0');
  });

  it('the new column has a default, so old links keep working', () => {
    expect(src('../../packages/database/prisma/migrations/20261229090000_cofounder_name_index/migration.sql'))
      .toContain('ADD COLUMN IF NOT EXISTS "nameIndex" INTEGER NOT NULL DEFAULT 0');
  });
});
