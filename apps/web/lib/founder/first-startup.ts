import { prisma } from '@udyaibase/database';

/**
 * Is this the founder's first startup being added? True while they own none, and still true on the screen that
 * follows submitting it (`createdId` names it), so the success card is part of the same focused flow.
 * A founder who already has a listing gets the normal portal around the form.
 */
export async function isFirstStartupFlow(founderUserId: string, createdId?: string | null): Promise<boolean> {
  const owned = await prisma.startup.findMany({ where: { ownerId: founderUserId, deletedAt: null }, select: { id: true }, take: 2 });
  return firstStartupRule(owned.map((s) => s.id), createdId);
}

/** The rule itself, without the database. */
export function firstStartupRule(ownedIds: string[], createdId?: string | null): boolean {
  if (ownedIds.length === 0) return true;
  return ownedIds.length === 1 && !!createdId && ownedIds[0] === createdId;
}
