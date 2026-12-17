export const revalidate = 300;

import { Metadata } from 'next';
import { Download } from 'lucide-react';
import { jsonLd } from '@/lib/json-ld';
import { getFundingRounds } from '@/lib/funding/rounds';
import { byCity, byInvestor, fundingFaq, inScope, monthsWithRounds, moneyLabel, newestFirst, summarize } from '@/lib/funding/insights';
import { breadcrumbSchema, datasetSchema, faqSchema, roundsItemListSchema } from '@/lib/funding/schema';
import FundingRoundList from './_components/FundingRoundList';
import FundingFaq from './_components/FundingFaq';
import FundingExplore from './_components/FundingExplore';
import FundingDashboardLoader from './FundingDashboardLoader';
import FundingSignupNudge from './FundingSignupNudge';


const PAGE_URL = 'https://udyaibase.com/funding';
const istDate = (d: string | Date) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** India-first: the page targets "AI startup funding India"; the dashboard's Global switch shows everything. */
async function loadIndia() {
  const all = await getFundingRounds().catch((e) => { console.error('[funding] rounds', e); return []; });
  const india = inScope(all, 'india');
  return { all, india, summary: summarize(india) };
}

export async function generateMetadata(): Promise<Metadata> {
  const { india, summary } = await loadIndia();
  const year = summary.year;
  // The layout adds "| Udyaibase"; an absolute title keeps this one inside Google's ~60 characters.
  const title = `AI Startup Funding India ${year} — Live Tracker, Deals & Trends`;
  const deals = india.length >= 100 ? `${Math.floor(india.length / 10) * 10}+` : `${india.length}`;
  const description = india.length
    ? `Track ${deals} Indian AI startup funding rounds live — ${moneyLabel(summary.paise, summary.cents).split(' (')[0]} raised, top investors, city and sector trends. Updated daily.`
    : 'Live tracker of Indian AI startup funding rounds — deals, investors, city and sector trends. Updated daily.';
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: PAGE_URL },
    openGraph: { title, description, type: 'website', url: PAGE_URL, siteName: 'Udyaibase', images: [{ url: 'https://udyaibase.com/og-image.webp', width: 2250, height: 1181 }] },
    twitter: { card: 'summary_large_image', title, description, images: ['https://udyaibase.com/og-image.webp'] },
  };
}

export default async function FundingPage() {
  const { india, summary } = await loadIndia();
  const updated = istDate(summary.latestDate ?? new Date());
  const latest = newestFirst(india).slice(0, 25);
  const faq = fundingFaq(summary, 'india', updated);
  const cities = byCity(india).filter((c) => c.deals >= 3).slice(0, 5);
  const months = monthsWithRounds(india, 3).slice(0, 5);
  const investors = byInvestor(india).filter((i) => i.deals >= 2).slice(0, 5);

  const schemas = [
    datasetSchema({
      name: `AI Startup Funding in India (${summary.year}) — Udyaibase Tracker`,
      description: `Funding rounds raised by AI startups headquartered in India: ${summary.deals} rounds worth ${moneyLabel(summary.paise, summary.cents)}, with round type, amount, date, investors and city.`,
      url: PAGE_URL,
      dateModified: summary.latestDate,
      keywords: ['AI startup funding India', 'Indian AI startups', 'venture capital', 'AI funding rounds', 'AI investors India'],
      spatial: 'India',
    }),
    roundsItemListSchema('Latest AI funding rounds in India', PAGE_URL, latest),
    faqSchema(faq),
    breadcrumbSchema([{ name: 'Home', url: 'https://udyaibase.com' }, { name: 'AI Startup Funding India', url: PAGE_URL }]),
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-10">
      {schemas.map((s, i) => <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(s) }} />)}

      {/* Hero: label, title and a short line on the left; the India / Global switch and the data downloads on the
          right. The switch belongs to the dashboard, which loads after the page, so it draws itself into the empty
          holder below (id="funding-scope-tabs") when it is ready. */}
      <section className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 sm:mb-7">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col items-start">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.08em] text-brand font-jakarta">
            <span aria-hidden className="h-[7px] w-[7px] rounded-full bg-brand" />Live tracker
          </span>
          <h1 className="mt-3.5 [text-wrap:balance] font-sora text-[30px] font-extrabold leading-[1.08] tracking-[-0.035em] text-navy dark:text-white sm:text-[40px] lg:text-5xl lg:leading-[1.06]">
            AI startup funding in India
          </h1>
          <p className="mt-3.5 max-w-[560px] text-[15px] leading-[1.55] text-gray-600 dark:text-gray-300 font-jakarta sm:text-[17px]">
            Every funding round raised by Indian AI startups, with the source behind each number.
          </p>
          <p className="mt-3.5 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">
            Last updated <time dateTime={(summary.latestDate ?? new Date().toISOString()).slice(0, 10)}>{updated}</time>
            <span aria-hidden> · </span><span id="funding-scope-note">Startups headquartered in India</span>
          </p>
        </div>
        <div className="flex flex-[1_1_300px] flex-col items-start gap-3 lg:items-end">
          <div id="funding-scope-tabs" className="min-h-[48px]" />
          <div className="flex flex-wrap gap-2">
            <a href="#funding-data" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-gray-300 bg-white px-3.5 text-[13px] font-bold text-navy font-jakarta transition-colors hover:border-gray-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:hover:border-gray-500">
              <Download className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden />PDF snapshot
            </a>
            <a href="#funding-data" className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-[#0B0F19] px-3.5 text-[13px] font-bold text-white font-jakarta transition-colors hover:bg-[#1b2233] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200">
              <Download className="h-[15px] w-[15px]" strokeWidth={2.2} aria-hidden />Excel dataset
            </a>
          </div>
        </div>
      </section>

      {/* Interactive dashboard (India by default, Global switch). It needs every round, so it loads them after
          the page has shown instead of carrying them inside the page. */}
      <FundingDashboardLoader />
      {/* For signed-out readers: the sign-up card, a few seconds after arriving, on a gentle schedule. */}
      <FundingSignupNudge />

      <div className="mt-6 sm:mt-10 space-y-4 sm:space-y-8">
        <FundingRoundList
          id="latest-rounds"
          title="Latest AI funding rounds in India"
          intro="The 25 most recent rounds raised by Indian AI startups. Open any round for its investors and details."
          rounds={latest}
        />
        <FundingExplore cities={cities} months={months} investors={investors} />
        {/* The plain-sentence summary of these numbers is not shown as its own block: the cards above and the FAQ
            answers below already say the same facts. */}
        <FundingFaq id="faq"title="VC funding for AI startups in India: FAQ" faq={faq} />
      </div>
    </div>
  );
}
