import type { Metadata } from 'next';
import { ArrowUpRight } from 'lucide-react';
import { getActiveCreativeForZone, getActiveSponsorsDirect } from '@/lib/db';
import { getHomeData } from '@/lib/home';
import { SponsorStrip } from '@/components/ClientOnly';
import HomeHero from '@/components/home/HomeHero';
import FounderSuite, { type SuiteLive } from '@/components/home/FounderSuite';
import { inrLabel, roundLabel } from '@/lib/funding/format';
import { eventInstant, cleanTimeZone } from '@/lib/events/zoned-time';
import { Closing, Ecosystem, Events, Jobs, Launches, StartupsFunding, StatBand, Stories, Tools } from '@/components/home/HomeSections';

// The home page's own address (the title and description come from the site settings in the root layout).
export const metadata: Metadata = { alternates: { canonical: '/' } };

// Rebuilt at most every 5 minutes, so visitors get a cached page and the numbers stay fresh.
export const revalidate = 300;

/**
 * The home page. Every figure and list comes from the database (lib/home.ts); a section with nothing to show
 * leaves itself out. On phones each section shows less (three cards instead of six): the
 * cuts are CSS only, so there is one page for search engines and for every screen.
 */
export default async function HomePage() {
  const [data, sectionAd, sponsors] = await Promise.all([
    getHomeData(),
    getActiveCreativeForZone('H3_SECTION_SPONSOR'),
    getActiveSponsorsDirect(),
  ]);
  const { stats } = data;
  const activeSponsors = (sponsors as any[]) || [];
  // "See the pay first" is said only when most of the jobs open right now show it.

  // The pictures in the founder tools block are real, public records: the top-scoring startup and the next event.
  const sp = data.spotlight;
  const ev = data.events[0];
  const suiteLive: SuiteLive = {
    startup: sp ? {
      name: sp.name, slug: sp.slug, logoUrl: sp.logoUrl, impactScore: sp.impactScore, isVerified: sp.isVerified,
      line: [sp.category, sp.city, roundLabel(sp.stage)].filter(Boolean).join(' · '),
      facts: [
        sp.lastRound && { label: `Latest round · ${roundLabel(sp.lastRound.label)}`, value: inrLabel(sp.lastRound.paise) ?? '' },
        { label: 'Open jobs', value: String(sp.openJobs) },
        sp.followers > 0 && { label: 'Followers', value: sp.followers.toLocaleString('en-IN') },
        { label: 'Stage', value: roundLabel(sp.stage) },
      ].filter(Boolean).slice(0, 4) as { label: string; value: string }[],
    } : null,
    event: ev ? {
      title: ev.title, registered: ev.registrationCount, capacity: ev.capacity,
      when: eventInstant(ev.startAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: cleanTimeZone(ev.timezone) }),
    } : null,
    jobTitle: data.jobs[0]?.title ?? null,
  };

  return (
    <>
      <HomeHero cities={data.cities} />

      {/* One plain sentence for screen readers and search engines about what the site is. */}
      <p className="sr-only">
        Udyaibase brings India&apos;s AI ecosystem together in one place: AI jobs, AI startups, AI tools, AI events,
        funding rounds and founder stories. Job seekers and students can find work and tools. Founders can list
        their startup, hire and run events.
      </p>

      <StatBand stats={stats} />

      <Ecosystem stats={stats} />
      <Jobs jobs={data.jobs} total={stats.openJobs} />

      {(sectionAd || activeSponsors.length > 0) && (
        <aside aria-label="Sponsor" className="mt-9 border-y border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900/40 sm:mt-16">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            {sectionAd ? (
              <a href={sectionAd.ctaUrl} target="_blank" rel="noopener noreferrer sponsored" className="group flex min-h-11 items-center justify-center gap-2 py-3 sm:gap-3">
                <span className="font-jakarta text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">Sponsored</span>
                <span className="font-sora text-xs font-bold text-brand transition-colors group-hover:text-brand dark:group-hover:text-brand sm:text-sm">{sectionAd.companyName}</span>
                <span className="hidden font-jakarta text-sm text-gray-500 dark:text-gray-400 sm:inline">{sectionAd.headline}</span>
                <ArrowUpRight aria-hidden className="h-3.5 w-3.5 text-brand" />
              </a>
            ) : (
              <SponsorStrip sponsors={activeSponsors} />
            )}
          </div>
        </aside>
      )}

      <Events events={data.events} />
      {/* New launches come before the popular list: fresh tools get seen first. */}
      <Launches launches={data.launches} />
      <Tools tools={data.tools} categories={data.toolCategories} total={stats.tools} />
      <StartupsFunding data={data} />
      <Stories stories={data.stories} />

      <section id="founders" aria-labelledby="home-founders" className="mx-auto max-w-7xl scroll-mt-28 px-4 pt-9 sm:px-6 sm:pt-16 lg:px-8">
        <div className="mx-auto mb-4 max-w-3xl text-center sm:mb-7">
          <h2 id="home-founders" className="font-sora text-[22px] font-bold leading-tight tracking-tight text-gray-900 dark:text-white sm:text-[40px]">
            Tools for founders
          </h2>
          <p className="mt-2 font-jakarta text-[13px] leading-snug text-gray-600 dark:text-gray-400 sm:mt-3 sm:text-base sm:leading-relaxed">
            Start free. Add hiring and events later.
          </p>
        </div>
        <FounderSuite live={suiteLive} />
      </section>

      <Closing openJobs={stats.openJobs} startups={stats.startups} />
    </>
  );
}
