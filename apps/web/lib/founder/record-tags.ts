import { notifyTaggedFounders, syncArticleMentions } from '@udyaibase/database/article-mentions';
import { refreshPaths } from '@/lib/revalidate';
import { forgetPublicFounder } from '@/lib/founder/public-profile';

/**
 * After a founder's story or update is saved for others to see: record who and what it tags, tell tagged founders
 * (once, and only if it's live), and refresh the pages that list it. A failure here never loses the story.
 */
export async function recordTags(articleId: string, html: string): Promise<void> {
  try {
    const paths = await syncArticleMentions(articleId, html);
    await notifyTaggedFounders(articleId);
    if (paths.length) {
      refreshPaths(paths);
      await forgetPublicFounder(...paths.filter((p) => p.startsWith('/founders/')).map((p) => p.slice('/founders/'.length)));
    }
  } catch (err) {
    console.error('[record-tags]', err instanceof Error ? err.message : 'unknown error');
  }
}
