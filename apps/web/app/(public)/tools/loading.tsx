/**
 * What shows while the AI Tools page loads. It mirrors the real page in the same order, so nothing jumps when the
 * content arrives: the hero panel (counts, two-line title, search, popular searches, trending tools), the category
 * cards with three tools each, the tool of the week, new launches, and the short list of tools.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const SOFT = 'rounded bg-gray-100 dark:bg-gray-800/70';
const CARD = 'rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

export default function ToolsLoading() {
  return (
    <div className="mx-auto max-w-7xl animate-pulse px-4 pb-10 pt-4 motion-reduce:animate-none sm:px-6 sm:py-8 sm:pb-10 lg:px-8" aria-busy="true" aria-label="Loading AI tools">
      {/* Hero panel */}
      <div className="flex flex-col items-center rounded-2xl border border-gray-200/80 bg-white px-4 pb-6 pt-7 dark:border-gray-800 dark:bg-gray-900/40 sm:px-10 sm:pb-14 sm:pt-16">
        <div className={`${SOFT} h-4 w-40`} />
        <div className={`${BAR} mt-4 h-8 w-[80%] max-w-[34rem] sm:mt-5 sm:h-12`} />
        <div className="mt-2 h-8 w-[92%] max-w-[40rem] rounded bg-brand/20 sm:h-12" />
        <div className={`${SOFT} mt-4 h-4 w-[86%] max-w-[30rem] sm:mt-6 sm:h-5`} />
        <div className={`${SOFT} mt-2 h-4 w-1/2 max-w-[16rem] sm:h-5`} />
        <div className="mt-5 h-12 w-full max-w-3xl rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900 sm:mt-8 sm:h-16" />
        <div className="mt-3 flex w-full max-w-3xl justify-center gap-2 overflow-hidden sm:mt-4">
          {['w-36', 'w-24', 'w-28', 'w-40'].map((w, i) => <div key={w} className={`h-6 ${w} shrink-0 rounded-full bg-gray-100 dark:bg-gray-800 sm:h-7 ${i > 1 ? 'hidden sm:block' : ''}`} />)}
        </div>
        <div className="mt-6 w-full max-w-4xl border-t border-gray-100 pt-5 dark:border-gray-800 sm:mt-10 sm:pt-7">
          <div className={`${SOFT} mx-auto h-3 w-32`} />
          <div className="mt-4 flex justify-center gap-2 overflow-hidden sm:gap-3">
            {rows(6).map((i) => <div key={i} className={`h-9 w-28 shrink-0 rounded-full border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 ${i > 2 ? 'hidden sm:block' : ''}`} />)}
          </div>
        </div>
      </div>

      {/* Browse by category: cards with three tools each */}
      <div className="mt-12 sm:mt-16">
        <div className={`${BAR} mb-4 h-6 w-48`} />
        <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {rows(8).map((i) => (
            <div key={i} className={`${CARD} w-[82%] shrink-0 sm:w-auto ${i > 3 ? 'hidden lg:block' : ''}`}>
              <div className="flex items-center gap-3 p-4">
                <div className="h-9 w-9 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
                <div>
                  <div className={`${BAR} h-4 w-24`} />
                  <div className={`${SOFT} mt-1.5 h-3 w-14`} />
                </div>
              </div>
              <div className="space-y-4 px-4 pb-4">
                {rows(3).map((r) => (
                  <div key={r} className="flex items-center gap-3">
                    <div className={`${SOFT} h-3 w-3`} />
                    <div className="h-8 w-8 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
                    <div className="flex-1">
                      <div className={`${BAR} h-3.5 w-24`} />
                      <div className={`${SOFT} mt-1.5 h-3 w-full`} />
                    </div>
                  </div>
                ))}
              </div>
              <div className="border-t border-gray-100 p-4 dark:border-gray-800">
                <div className={`${SOFT} h-3.5 w-28`} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tool of the week, with two runners-up beside it */}
      <div className="mt-8 sm:mt-12">
        <div className={`${BAR} mb-4 h-6 w-44`} />
        <div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4">
          <div className={`${CARD} p-5`}>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800" />
              <div>
                <div className={`${BAR} h-5 w-36`} />
                <div className={`${SOFT} mt-2 h-3.5 w-20`} />
              </div>
            </div>
            <div className={`${SOFT} mt-5 h-4 w-full`} />
            <div className={`${SOFT} mt-2 h-4 w-2/3`} />
            <div className="mt-6 flex justify-between">
              <div className={`${SOFT} h-6 w-14 !rounded-full`} />
              <div className={`${SOFT} h-4 w-20`} />
            </div>
          </div>
          <div className="hidden flex-col gap-3 lg:flex">
            {rows(2).map((i) => (
              <div key={i} className={`${CARD} flex flex-1 items-center gap-3 p-4`}>
                <div className="h-10 w-10 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
                <div className="flex-1">
                  <div className={`${BAR} h-4 w-28`} />
                  <div className={`${SOFT} mt-2 h-3.5 w-3/4`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* New launches */}
      <div className="mt-12 sm:mt-14">
        <div className="mb-4 flex items-center justify-between">
          <div className={`${BAR} h-6 w-52`} />
          <div className={`${SOFT} h-4 w-20`} />
        </div>
        <div className="h-20 rounded-lg border border-dashed border-gray-200 dark:border-gray-800" />
      </div>

      {/* Short list of tools */}
      <div className="mt-10 sm:mt-12">
        <div className="mb-4 flex gap-2">
          <div className={`${BAR} h-8 w-24 !rounded-full`} />
          <div className={`${SOFT} h-8 w-16 !rounded-full`} />
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {rows(8).map((i) => (
            <div key={i} className={`${CARD} p-4 ${i > 3 ? 'hidden sm:block' : ''}`}>
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
                <div>
                  <div className={`${BAR} h-4 w-24`} />
                  <div className={`${SOFT} mt-1.5 h-3 w-14`} />
                </div>
              </div>
              <div className={`${SOFT} mt-4 h-3.5 w-full`} />
              <div className={`${SOFT} mt-2 h-3.5 w-2/3`} />
              <div className="mt-4 flex justify-between">
                <div className={`${SOFT} h-3 w-16`} />
                <div className={`${SOFT} h-5 w-12 !rounded-full`} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
