import { getFundingRounds } from '@/lib/funding/rounds';
import { inrLabel } from '@/lib/funding/format';
import { listArticles } from '@/lib/articles/list';
import { articlePath } from '@/lib/seo';
import NewsletterClient from './NewsletterClient';

// The two newest rounds are read from the site's own funding data, refreshed hourly.
export const revalidate = 3600;

/**
 * The newsletter page. The small "funding" box in the design shows real rounds from the site, never sample names:
 * the two newest that have an amount. With none, the box is simply left out. The founder stories item shows the
 * site's newest real story in the same way.
 */
export default async function NewsletterPage() {
  // Asked for together: neither needs the other.
  const [all, stories] = await Promise.all([
    getFundingRounds().catch(() => []),
    listArticles('stories', {}, { limit: 1 }).catch(() => null),
  ]);
  const rounds = [...all]
    .filter((r) => inrLabel(r.amountInr))
    .sort((a, b) => new Date(b.announcedAt).getTime() - new Date(a.announcedAt).getTime())
    .slice(0, 2)
    .map((r) => ({ name: r.startupName, amount: inrLabel(r.amountInr)! }));
  // The newest founder story on the site, for the "founder stories" item. With none, a plain line stands in.
  const newest = stories?.items?.[0];
  const story = newest?.title && newest?.slug
    ? { title: String(newest.title), href: articlePath(newest.type, newest.slug), by: (newest.authorName || newest.startupName || null) as string | null }
    : null;
  return <NewsletterClient rounds={rounds} story={story} />;
}
