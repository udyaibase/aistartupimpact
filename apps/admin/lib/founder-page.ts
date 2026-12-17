import { prisma } from '@udyaibase/database';
import { notifyFounder } from '@/lib/founder-notify';
import { refreshPublic } from '@/lib/refresh-public';
import { invalidateFounderPageCache } from '@/lib/cache-invalidate';

/**
 * Taking a founder's public page down, or putting it back (our team's control, separate from the founder's own
 * "Show my profile publicly" switch). While it's down the page answers "not found", the founder leaves the
 * directory, the sitemap and the @ picker, and their name stops linking from startup pages and stories.
 * The founder is told in their portal, with the reason. Returns the founder's handle, or null if there's no such founder.
 */
export async function setFounderPageHidden(founderId: string, hide: boolean, reason?: string | null): Promise<string | null> {
  const why = (reason ?? '').trim().slice(0, 500) || null;
  const founder = await prisma.founderUser.findUnique({ where: { id: founderId }, select: { handle: true, profileHiddenAt: true } });
  if (!founder) return null;
  await prisma.founderUser.update({
    where: { id: founderId },
    data: hide ? { profileHiddenAt: founder.profileHiddenAt ?? new Date(), profileHiddenReason: why } : { profileHiddenAt: null, profileHiddenReason: null },
  });
  if (hide !== !!founder.profileHiddenAt) {
    await notifyFounder(founderId, hide
      ? { type: 'profile_hidden', title: 'Your public page was taken down', message: why ? `Our team took your public founder page down: ${why}` : 'Our team took your public founder page down after a review. Contact Support if you think this is a mistake.', link: '/founder/support' }
      : { type: 'profile_restored', title: 'Your public page is back', message: 'Our team restored your public founder page.', link: '/founder/profile?tab=public' });
  }
  if (founder.handle) {
    await invalidateFounderPageCache(founder.handle);
    await refreshPublic([], [`/founders/${founder.handle}`, '/founders']);
  }
  return founder.handle;
}
