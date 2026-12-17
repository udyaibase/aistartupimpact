import Link from 'next/link';
import { ArrowRight, CalendarDays, MapPin, Users, type LucideIcon } from 'lucide-react';
import { moneyLabel, monthTitle, type Group } from '@/lib/funding/insights';

/** `lead` is read by screen readers and search engines before the label ("AI funding in" + "Bengaluru"), but not shown. */
type Item = { href: string; label: string; meta: string; sub?: string; lead?: string };

/** One column: an icon and a heading, then rows where the whole row is the link. */
function Column({ icon: Icon, title, items }: { icon: LucideIcon; title: string; items: Item[] }) {
  if (!items.length) return null;
  return (
    <div className="min-w-0 rounded-2xl bg-gray-50 p-2 dark:bg-gray-800/40">
      <h3 className="flex items-center gap-2.5 px-2.5 pb-2 pt-2.5 font-sora text-[15px] font-bold text-navy dark:text-white">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-gray-600 ring-1 ring-gray-200 dark:bg-gray-900 dark:text-gray-300 dark:ring-gray-700">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        {title}
      </h3>
      <ul>
        {items.map((it) => (
          <li key={it.href}>
            <Link
              href={it.href}
              className="group flex min-h-[44px] items-center gap-3 rounded-xl px-2.5 py-2 font-jakarta transition-colors hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:hover:bg-gray-900"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-navy group-hover:text-brand dark:text-white">{it.lead && <span className="sr-only">{it.lead} </span>}{it.label}</span>
                {it.sub && <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{it.sub}</span>}
              </span>
              <span className="shrink-0 text-[13px] font-bold tabular-nums text-navy dark:text-white">{it.meta}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-300 transition-colors group-hover:text-brand dark:text-gray-600" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Internal links from a funding page to its hub pages: cities, monthly reports and investors. */
export default function FundingExplore({ cities, months, investors }: {
  cities: Group[]; months: { slug: string; year: number; month: number; deals: number }[]; investors: Group[];
}) {
  return (
    <section aria-labelledby="explore-heading" className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6">
      <h2 id="explore-heading" className="font-sora font-extrabold text-[17px] sm:text-lg leading-tight tracking-[-0.01em] text-navy dark:text-white">Explore AI startup funding in India</h2>
      <p className="mt-1 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">Open a city, a month or an investor to see its rounds.</p>
      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Column icon={MapPin} title="By city" items={cities.map((c) => ({ href: `/funding/india/${c.slug}`, lead: 'AI funding in', label: c.name, sub: count(c.deals, 'round', 'rounds'), meta: moneyLabel(c.paise, c.cents).split(' (')[0] }))} />
        <Column icon={CalendarDays} title="Monthly reports" items={months.map((m) => ({ href: `/funding/india/${m.slug}`, lead: 'AI funding report,', label: monthTitle(m.year, m.month), meta: count(m.deals, 'round', 'rounds') }))} />
        <Column icon={Users} title="Top investors" items={investors.map((i) => ({ href: `/funding/investors/${i.slug}`, label: i.name, meta: count(i.deals, 'deal', 'deals') }))} />
      </div>
    </section>
  );
}
