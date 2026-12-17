import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page not found',
  robots: { index: false, follow: true },
};

const PLACES = [
  { href: '/jobs', label: 'AI jobs' },
  { href: '/startups', label: 'Startups' },
  { href: '/tools', label: 'AI tools' },
  { href: '/events', label: 'Events' },
  { href: '/news', label: 'News' },
];

/** Shown for any address that does not exist: says so plainly and offers the main sections. */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 py-16 text-center">
      <p className="font-jakarta text-sm font-semibold text-brand">404</p>
      <h1 className="mt-2 font-sora text-2xl font-extrabold text-navy dark:text-white sm:text-3xl">We can’t find that page</h1>
      <p className="mt-3 font-jakarta text-sm text-gray-600 dark:text-gray-300">
        The address may be mistyped, or the page may have moved or been removed.
      </p>
      <Link href="/" className="mt-6 inline-flex min-h-[44px] items-center rounded-xl bg-brand px-5 font-jakarta text-sm font-bold text-white hover:bg-brand-600">
        Go to the home page
      </Link>
      <nav aria-label="Main sections" className="mt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 font-jakarta text-sm">
        {PLACES.map((p) => (
          <Link key={p.href} href={p.href} className="text-gray-700 underline underline-offset-4 hover:text-brand dark:text-gray-200">{p.label}</Link>
        ))}
      </nav>
    </main>
  );
}
