import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@udyaibase/database';
import { founderApi, tooMany } from '@/lib/founder/api-session';
import { founderWriteRateLimit } from '@/lib/rate-limit';
import { logFounderActivity } from '@/lib/founder/activity';
import { articlePath, forgetPublicFounder } from '@/lib/founder/public-profile';
import { refreshPaths } from '@/lib/revalidate';
import { untagFounder } from '@/lib/founder/untag';

export const dynamic = 'force-dynamic';

/**
 * "Remove my tag": a founder takes themselves out of an article that tagged them. Their name stays in the text as
 * the author wrote it, but it no longer links to their page, the article no longer shows on their page, and a later
 * edit of the article can't quietly tag them again. Only ever acts on the signed-in founder's own tag.
 */
export async function DELETE(request: NextRequest, props: { params: Promise<{ articleId: string }> }) {
  const guard = await founderApi();
  if (guard.error) return guard.error;
  const { userId } = guard.session;
  const limited = await tooMany(founderWriteRateLimit, `untag:${userId}`);
  if (limited) return limited;
  const { articleId } = await props.params;

  try {
    const tag = await prisma.articleFounderMention.findUnique({
      where: { articleId_founderId: { articleId, founderId: userId } },
      select: { removedAt: true, Article: { select: { slug: true, type: true, content: true } } },
    });
    if (!tag) return NextResponse.json({ success: false, error: 'You aren’t tagged in that article.' }, { status: 404 });
    if (tag.removedAt) return NextResponse.json({ success: true });

    const [me, old] = await Promise.all([
      prisma.founderUser.findUnique({ where: { id: userId }, select: { handle: true } }),
      prisma.founderHandleHistory.findMany({ where: { founderId: userId }, select: { handle: true } }),
    ]);
    const handles = [me?.handle, ...old.map((h) => h.handle)].filter((h): h is string => !!h);
    const content = typeof tag.Article.content === 'string' ? untagFounder(tag.Article.content, userId, handles) : null;

    await prisma.$transaction([
      prisma.articleFounderMention.update({ where: { articleId_founderId: { articleId, founderId: userId } }, data: { removedAt: new Date() } }),
      ...(content !== null && content !== tag.Article.content ? [prisma.article.update({ where: { id: articleId }, data: { content } })] : []),
    ]);

    await forgetPublicFounder(me?.handle);
    refreshPaths([articlePath(tag.Article.type, tag.Article.slug), ...(me?.handle ? [`/founders/${me.handle}`] : [])]);
    await logFounderActivity(userId, 'mention_removed', { request, metadata: { articleId } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('[founder/mentions DELETE]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ success: false, error: 'Couldn’t remove the tag. Please try again.' }, { status: 500 });
  }
}
