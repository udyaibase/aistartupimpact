import { prisma } from '@udyaibase/database';
import { HANDLE_MAX, handleProblem, toHandle } from '@/lib/founder/handle';

/**
 * Profile addresses to try for a name, in order: "asha-rao", "asha-rao-2", "asha-rao-3"… A name with no usable
 * letters, too short, or reserved becomes "founder-2", "founder-3"… (never the bare word, which is reserved).
 * The same rule the first migration used for founders who existed then.
 */
export function handleCandidates(name: string, count = 40): string[] {
  const made = toHandle(name);
  const base = handleProblem(made) ? 'founder' : made;
  const out: string[] = [];
  for (let n = 1; out.length < count; n++) {
    const suffix = n === 1 ? '' : `-${n}`;
    const candidate = `${base.slice(0, HANDLE_MAX - suffix.length).replace(/-+$/g, '')}${suffix}`;
    if (!handleProblem(candidate)) out.push(candidate);
  }
  return out;
}

/**
 * Give a founder a profile address if they have none, so their public page (/founders/<handle>) exists without
 * them having to visit the profile editor first. Founders who signed up after the first migration had none.
 * Never changes an address that is already set. Returns the address, or null if none could be given.
 */
export async function ensureFounderHandle(founderId: string, name: string): Promise<string | null> {
  const me = await prisma.founderUser.findUnique({ where: { id: founderId }, select: { handle: true } });
  if (!me) return null;
  if (me.handle) return me.handle;
  for (const candidate of handleCandidates(name)) {
    const [taken, used] = await Promise.all([
      prisma.founderUser.findFirst({ where: { handle: candidate }, select: { id: true } }),
      // An address someone used before still redirects to them: it is not free.
      prisma.founderHandleHistory.findUnique({ where: { handle: candidate }, select: { founderId: true } }),
    ]);
    if (taken || used) continue;
    try {
      // Only if still empty: two requests at once must not overwrite each other.
      const done = await prisma.founderUser.updateMany({ where: { id: founderId, handle: null }, data: { handle: candidate } });
      if (done.count === 1) return candidate;
      const now = await prisma.founderUser.findUnique({ where: { id: founderId }, select: { handle: true } });
      return now?.handle ?? null;
    } catch {
      // Someone took it in the same moment (the unique index decided): try the next one.
    }
  }
  return null;
}

/**
 * Whether someone else has this profile address: another founder uses it now, or it is kept for another founder's
 * old address (which still redirects to them). The founder's own current or old addresses are not "taken".
 * One rule for the live check while typing and for saving.
 */
export async function handleIsTaken(handle: string, founderId: string): Promise<boolean> {
  const [taken, kept] = await Promise.all([
    prisma.founderUser.findFirst({ where: { handle, NOT: { id: founderId } }, select: { id: true } }),
    prisma.founderHandleHistory.findUnique({ where: { handle }, select: { founderId: true } }),
  ]);
  return !!taken || (!!kept && kept.founderId !== founderId);
}
