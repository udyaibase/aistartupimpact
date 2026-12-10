import type { Metadata } from 'next';
import { connection } from 'next/server';
import { prisma } from '@udyaibase/database';
import { newsletterLinkValid } from '@/lib/newsletter-link';
import TrackingChoice from './TrackingChoice';

export const metadata: Metadata = { title: 'Newsletter tracking', robots: { index: false, follow: false } };

/** Where the "Stop counting my opens and clicks" link in each newsletter leads. The link is signed for one subscriber. */
export default async function NewsletterTrackingPage({ searchParams }: { searchParams: Promise<{ e?: string; s?: string }> }) {
  await connection();
  const { e, s } = await searchParams;
  const email = (e ?? '').trim().toLowerCase().slice(0, 254);
  const valid = !!email && newsletterLinkValid('preferences', email, 'tracking', s ?? null);
  const row = valid ? await prisma.newsletterSubscriber.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { trackingOptOut: true } }).catch(() => null) : null;

  return (
    <main className="container-site py-12 max-w-xl">
      <h1 className="font-sora font-bold text-2xl text-navy dark:text-white mb-3">Newsletter tracking</h1>
      <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">
        We count which newsletters are opened and which links are clicked, so we can send more of what people read. You can turn this off for
        your address. You will keep receiving the newsletter either way.
      </p>
      {valid && row ? (
        <TrackingChoice email={email} signature={s ?? ''} initiallyOff={row.trackingOptOut} />
      ) : (
        <p role="alert" className="rounded-2xl border border-gray-200 dark:border-gray-800 p-5 text-sm text-gray-700 dark:text-gray-300">
          This link is not valid any more. Open the link at the bottom of your latest newsletter, or write to privacy@udyaibase.com.
        </p>
      )}
    </main>
  );
}
