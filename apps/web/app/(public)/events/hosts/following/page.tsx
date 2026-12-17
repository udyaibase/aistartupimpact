import type { Metadata } from 'next';
import Link from 'next/link';
import { prisma } from '@udyaibase/database';
import { verifyHostFollowToken } from '@/lib/events/after-event';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Following', robots: { index: false, follow: false } };

/** Where the confirmation link lands: says the follow is on, and for whom. */
export default async function FollowingHostPage(props: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await props.searchParams;
  const id = verifyHostFollowToken(t, 'confirm');
  const f = id ? await prisma.eventOrganizerFollower.findUnique({ where: { id }, select: { confirmedAt: true, unsubscribedAt: true, organizer: { select: { name: true } } } }) : null;
  const on = !!f?.confirmedAt && !f.unsubscribedAt;
  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-6 sm:p-8">
        <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{on ? `You’re following ${f!.organizer.name}` : 'This link isn’t valid'}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {on ? `We’ll email you once each time ${f!.organizer.name} publishes a new event. Every email has a link to stop.` : 'Use the Confirm button in the email you received.'}
        </p>
        <Link href="/events" className="mt-5 inline-flex items-center justify-center h-11 px-5 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-sm font-semibold">Browse AI events</Link>
      </div>
    </div>
  );
}
