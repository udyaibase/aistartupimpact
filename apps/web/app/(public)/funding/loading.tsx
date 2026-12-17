import FundingDashboardSkeleton from './_components/FundingDashboardSkeleton';

/**
 * What shows while the funding page loads: the hero (label, title, two lines; the India / Global switch and the two
 * download buttons on the right), then the same dashboard placeholder the page itself shows while its rounds load.
 */
export default function FundingLoading() {
  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-10">
      {/* Hero: label, title and lines on the left; the switch and two download buttons on the right */}
      <div className="mb-5 flex animate-pulse flex-wrap items-end justify-between gap-x-6 gap-y-5 motion-reduce:animate-none sm:mb-7">
        <div className="min-w-0 flex-[999_1_560px]">
          <div className="h-7 w-32 rounded-full bg-brand/15" />
          <div className="mt-3.5 h-9 w-[85%] max-w-[30rem] rounded-lg bg-gray-200 dark:bg-gray-800 sm:h-12" />
          <div className="mt-3.5 h-4 w-full max-w-[34rem] rounded bg-gray-200 dark:bg-gray-800 sm:h-5" />
          <div className="mt-3.5 h-3.5 w-64 rounded bg-gray-200 dark:bg-gray-800" />
        </div>
        <div className="flex flex-[1_1_300px] flex-col items-start gap-3 lg:items-end">
          <div className="h-12 w-52 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <div className="flex gap-2">
            <div className="h-10 w-32 rounded-[10px] bg-gray-200 dark:bg-gray-800" />
            <div className="h-10 w-32 rounded-[10px] bg-gray-200 dark:bg-gray-800" />
          </div>
        </div>
      </div>

      <FundingDashboardSkeleton />
    </div>
  );
}
