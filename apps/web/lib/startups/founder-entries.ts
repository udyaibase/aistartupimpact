/**
 * Which person in a startup's Founders list a co-founder link belongs to.
 *
 * The list is plain text the owner typed, so two people can share a name. A link therefore remembers the name AND
 * which one of that name it is (the first, the second…), counted in list order. Pure rules, no database.
 */

export const nameKey = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

export type FounderEntry = { pos: number; name: string; role: string; /** 0 for the first person with this name, 1 for the second… */ nameIndex: number };
export type EntryLink = { id: string; name: string; nameIndex: number };

/** The people in the Founders list, in order, each with its number among the people of the same name. */
export function founderEntries(foundersData: unknown): FounderEntry[] {
  if (!Array.isArray(foundersData)) return [];
  const seen = new Map<string, number>();
  const out: FounderEntry[] = [];
  foundersData.forEach((f, pos) => {
    const name = f && typeof f === 'object' && typeof (f as { name?: unknown }).name === 'string' ? (f as { name: string }).name.trim() : '';
    if (!name) return;
    const key = nameKey(name);
    const nameIndex = seen.get(key) ?? 0;
    seen.set(key, nameIndex + 1);
    const role = typeof (f as { role?: unknown }).role === 'string' ? (f as { role: string }).role.trim() : '';
    out.push({ pos, name, role, nameIndex });
  });
  return out;
}

/**
 * The owner's own line in the list: the first person with the owner's name. When the owner's account name is not in
 * the list (a nickname, a different spelling), it is the first line, which is what the public page has always shown
 * as the owner. That line already links to the owner, so it is never offered for a co-founder link.
 */
export function ownerEntry(entries: FounderEntry[], ownerName: string | null | undefined): FounderEntry | null {
  const key = nameKey(ownerName);
  return (key ? entries.find((e) => nameKey(e.name) === key) : undefined) ?? entries[0] ?? null;
}

/** Each link with the person it belongs to. A link whose person is no longer in the list has no entry. */
export function matchLinks<L extends EntryLink>(entries: FounderEntry[], links: L[]): { link: L; entry: FounderEntry | null }[] {
  const taken = new Set<number>();
  return links.map((link) => {
    const entry = entries.find((e) => !taken.has(e.pos) && nameKey(e.name) === nameKey(link.name) && e.nameIndex === link.nameIndex) ?? null;
    if (entry) taken.add(entry.pos);
    return { link, entry };
  });
}

/** The people the owner can still link: not the owner's own line, and not someone already linked or waiting. */
export function linkableEntries(entries: FounderEntry[], ownerName: string | null | undefined, openLinks: EntryLink[]): FounderEntry[] {
  const own = ownerEntry(entries, ownerName);
  const used = new Set(matchLinks(entries, openLinks).map((m) => m.entry?.pos).filter((p): p is number => p !== undefined));
  return entries.filter((e) => e.pos !== own?.pos && !used.has(e.pos));
}

/** What to call a person in a list: the role is added only when someone else there has the same name. */
export function entryLabel(entry: FounderEntry, entries: FounderEntry[]): string {
  const twins = entries.filter((e) => nameKey(e.name) === nameKey(entry.name)).length > 1;
  return twins ? `${entry.name} · ${entry.role || `no. ${entry.nameIndex + 1}`}` : entry.name;
}
