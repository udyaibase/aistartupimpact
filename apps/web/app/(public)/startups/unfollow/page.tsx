import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@udyaibase/database';
import { verifyStartupFollowToken, verifyToolFollowToken } from '@/lib/events/after-event';
import UnfollowButton from './UnfollowButton';

export const metadata: Metadata = { title: 'Unfollow', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/** Where the "Unfollow" link in a follow email lands, for a startup or an AI tool: one button, no sign-in. */
export default async function UnfollowPage(props: { searchParams: Promise<{ t?: string; a?: string; k?: string }> }) {
  const { t, a, k } = await props.searchParams;
  // "Stop all these emails" in the weekly email, as opposed to unfollowing one startup or tool.
  const all = a === 'all';
  // The link is for a followed AI tool (it signs the saved-tool row) rather than a followed startup.
  const tool = k === 'tool';
  const action = all ? 'stop-all' : 'stop';
  const id = tool ? verifyToolFollowToken(t, action) : verifyStartupFollowToken(t, action);

  // What the link points at, in one shape for both kinds.
  let follow: { name: string; slug: string; stopped: boolean; email: string; userId: string | null } | null = null;
  if (id && tool) {
    const saved = await prisma.savedTool.findUnique({ where: { id }, select: { userId: true, emailUpdates: true, WebUser: { select: { email: true } }, AiTool: { select: { name: true, slug: true } } } });
    if (saved) follow = { name: saved.AiTool.name, slug: saved.AiTool.slug, stopped: false, email: saved.WebUser.email.trim().toLowerCase(), userId: saved.userId };
  } else if (id) {
    const f = await prisma.startupFollow.findUnique({ where: { id }, select: { email: true, userId: true, unsubscribedAt: true, Startup: { select: { name: true, slug: true } } } });
    if (f) follow = { name: f.Startup.name, slug: f.Startup.slug, stopped: !!f.unsubscribedAt, email: f.email, userId: f.userId };
  }
  let stillOn = 0;
  if (all && follow) {
    const [startupsOn, toolsOn] = await Promise.all([
      prisma.startupFollow.count({ where: { email: follow.email, emailUpdates: true, unsubscribedAt: null } }),
      follow.userId ? prisma.savedTool.count({ where: { userId: follow.userId, emailUpdates: true } }) : Promise.resolve(0),
    ]);
    stillOn = startupsOn + toolsOn;
  }
  const kind = tool ? 'tool' : 'startup';

  return (
    <div className="mx-auto max-w-md px-4 py-16 font-jakarta">
      <div className="rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6">
        {!follow ? (
          <>
            <h1 className="font-sora text-xl font-bold text-navy dark:text-white">This link isn’t valid</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">Check that you opened the full link from the email. If you’re signed in, you can also unfollow from your saved list.</p>
            <Link href="/startups" className="mt-4 inline-block text-sm font-semibold text-brand hover:underline">Browse startups</Link>
          </>
        ) : all ? (
          <>
            <h1 className="font-sora text-xl font-bold text-navy dark:text-white">Stop all follow emails?</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">You’ll stop getting the weekly email about every startup and AI tool you follow. If you have an account, your list stays and you can turn emails back on from it.</p>
            <UnfollowButton token={t ?? ''} all kind={kind} name="" slug="" alreadyStopped={stillOn === 0} />
          </>
        ) : (
          <>
            <h1 className="font-sora text-xl font-bold text-navy dark:text-white">Unfollow {follow.name}?</h1>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">You’ll stop getting emails about {follow.name}{tool ? ', and it leaves your list' : ''}. You can follow again from its page at any time.</p>
            <UnfollowButton token={t ?? ''} kind={kind} name={follow.name} slug={follow.slug} alreadyStopped={follow.stopped} />
          </>
        )}
      </div>
    </div>
  );
}
