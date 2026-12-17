/**
 * The grey placeholder for the funding dashboard, in the same order and shape as the real thing: the key figures
 * card (four cells, the last one dark), top sectors beside top cities, the trends chart beside the stage ring, the
 * rounds table with its first five rows, and the downloads card. It is used twice: while the whole page loads
 * (loading.tsx) and while the dashboard fetches its rounds after the page has shown, so the two look the same and
 * nothing jumps when the real content arrives.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const SOFT = 'rounded bg-gray-100 dark:bg-gray-800/70';
const PANEL = 'rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

/** A card with a title and five rows of label, bar and amount: the sectors card and the cities card. */
function BarsCard() {
  return (
    <div className={`${PANEL} p-4 sm:p-6`}>
      <div className={`${BAR} h-5 w-44`} />
      <div className="mt-4 space-y-3.5 sm:mt-6">
        {rows(5).map((i) => (
          <div key={i}>
            <div className="mb-1.5 flex justify-between">
              <div className={`${SOFT} h-3.5 w-24`} />
              <div className={`${SOFT} h-3 w-20`} />
            </div>
            <div className="h-1.5 rounded-full bg-gray-100 dark:bg-gray-800 sm:h-2">
              <div className="h-full rounded-full bg-gray-200 dark:bg-gray-700" style={{ width: `${[100, 88, 30, 26, 14][i]}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function FundingDashboardSkeleton() {
  return (
    <div className="space-y-4 sm:space-y-8 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading the funding dashboard">
      {/* Key figures: one card, four cells */}
      <div className={`${PANEL} grid grid-cols-2 overflow-hidden lg:grid-cols-4`}>
        {rows(4).map((i) => (
          <div key={i} className={`flex flex-col gap-2 p-4 sm:p-6 ${i === 3 ? 'bg-gray-300 dark:bg-gray-800' : 'border-gray-100 dark:border-gray-800'} ${i % 2 === 0 ? 'border-r' : i === 1 ? 'lg:border-r' : ''} ${i < 2 ? 'border-b lg:border-b-0' : ''}`}>
            <div className={`h-3.5 w-28 rounded ${i === 3 ? 'bg-gray-200 dark:bg-gray-700' : 'bg-gray-100 dark:bg-gray-800/70'}`} />
            <div className={`h-7 w-24 rounded sm:h-9 sm:w-32 ${i === 3 ? 'bg-gray-100 dark:bg-gray-700' : 'bg-gray-200 dark:bg-gray-800'}`} />
            <div className={`h-3.5 w-32 max-w-full rounded ${i === 3 ? 'bg-gray-200 dark:bg-gray-700' : 'bg-gray-100 dark:bg-gray-800/70'}`} />
          </div>
        ))}
      </div>

      {/* Top sectors beside top cities */}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
        <BarsCard />
        <BarsCard />
      </div>

      {/* The trends chart beside the stage ring */}
      <div className="grid grid-cols-1 gap-4 sm:gap-8 lg:grid-cols-3">
        <div className={`${PANEL} p-4 sm:p-6 lg:col-span-2`}>
          <div className={`${BAR} h-5 w-64 max-w-full`} />
          <div className="mt-4 flex h-48 items-end gap-2 sm:mt-6 sm:h-80 sm:gap-4">
            {[8, 22, 28, 6, 6, 62, 10, 26, 12, 34, 100, 18].map((h, i) => (
              <div key={i} className="flex-1 rounded-t bg-gray-100 dark:bg-gray-800" style={{ height: `${h}%` }} />
            ))}
          </div>
        </div>
        <div className={`${PANEL} flex flex-col p-4 sm:p-6`}>
          <div className={`${BAR} h-5 w-52 max-w-full`} />
          <div className={`${SOFT} mt-2 h-3.5 w-40`} />
          <div className="flex flex-1 items-center justify-center py-5">
            <div className="h-36 w-36 rounded-full border-[18px] border-gray-100 dark:border-gray-800" />
          </div>
          <div className="space-y-3">
            {rows(3).map((i) => (
              <div key={i} className="flex items-center gap-2.5">
                <div className={`${BAR} h-2.5 w-2.5`} />
                <div className={`${SOFT} h-3.5 flex-1`} />
                <div className={`${SOFT} h-3.5 w-12`} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* The rounds table: filters, column names, five rows, then the "see all" row */}
      <div className={`${PANEL} overflow-hidden`}>
        <div className="flex flex-col gap-2 border-b border-gray-100 bg-gray-50/50 p-3 dark:border-gray-800 dark:bg-gray-800/30 sm:flex-row sm:items-center sm:p-5">
          <div className={`${BAR} h-5 w-56`} />
          <div className="flex flex-wrap gap-2">
            {rows(5).map((i) => <div key={i} className={`h-8 w-24 rounded-lg bg-gray-100 dark:bg-gray-800 ${i > 2 ? 'hidden sm:block' : ''}`} />)}
          </div>
        </div>
        <div className="h-11 border-b border-gray-100 bg-gray-50 dark:border-gray-800 dark:bg-gray-800/40" />
        {rows(5).map((i) => (
          <div key={i} className="flex h-[62px] items-center gap-4 border-b border-gray-100 px-3 dark:border-gray-800 sm:px-5">
            <div className="h-8 w-8 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
            <div className="min-w-0 flex-1">
              <div className={`${BAR} h-3.5 w-36 max-w-full`} />
              <div className={`${SOFT} mt-1.5 h-3 w-24`} />
            </div>
            <div className={`${SOFT} h-5 w-20 !rounded-full`} />
            <div className={`${BAR} hidden h-4 w-14 sm:block`} />
            <div className={`${SOFT} hidden h-4 w-40 lg:block`} />
            <div className={`${SOFT} hidden h-4 w-20 sm:block`} />
          </div>
        ))}
        <div className="flex h-11 items-center justify-center bg-gray-50 dark:bg-gray-800/40">
          <div className={`${BAR} h-3.5 w-32`} />
        </div>
      </div>

      {/* Downloads: a title, then two columns split by a thin line */}
      <div className={PANEL}>
        <div className="p-4 sm:p-6">
          <div className={`${BAR} h-5 w-56`} />
          <div className={`${SOFT} mt-2 h-3.5 w-full max-w-lg`} />
        </div>
        <div className="grid border-t border-gray-100 dark:border-gray-800 md:grid-cols-2">
          {rows(2).map((i) => (
            <div key={i} className={`p-4 sm:p-6 ${i === 0 ? 'border-b border-gray-100 dark:border-gray-800 md:border-b-0 md:border-r' : ''}`}>
              <div className="flex justify-between">
                <div className={`${BAR} h-4 w-36`} />
                <div className={`${SOFT} h-4 w-14`} />
              </div>
              <div className="mt-4 space-y-3.5">
                {rows(3).map((r) => <div key={r} className={`${SOFT} h-3.5 w-full max-w-sm`} />)}
              </div>
              <div className="mt-5 h-11 rounded-xl bg-gray-100 dark:bg-gray-800" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
