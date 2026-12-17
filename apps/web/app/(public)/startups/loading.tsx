/**
 * What shows while the AI Startups page loads. It mirrors the real page in the same order, so nothing jumps when
 * the content arrives: the white hero band (title, search, numbers, latest funding card), the sector grid (one tall
 * card and small cards), the hiring cards, the city and stage cards, and the newly added list.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const SOFT = 'rounded bg-gray-100 dark:bg-gray-800/70';
const CARD = 'rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

function Head({ wide = false }: { wide?: boolean }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4 sm:mb-5">
      <div>
        <div className={`${BAR} h-[22px] sm:h-[26px] ${wide ? 'w-48' : 'w-36'}`} />
        <div className={`${SOFT} mt-2 h-3.5 w-56 max-w-full`} />
      </div>
      <div className={`${SOFT} h-4 w-20 shrink-0`} />
    </div>
  );
}

export default function StartupsLoading() {
  return (
    <div className="animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading AI startups">
      {/* Hero band */}
      <div className="border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900/40">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 pb-8 pt-6 sm:px-6 sm:pb-10 sm:pt-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-12 lg:px-8">
          <div className="min-w-0">
            <div className={`${SOFT} h-4 w-36`} />
            <div className={`${BAR} mt-4 h-8 w-[88%] sm:mt-6 sm:h-11 lg:h-12 lg:w-[30rem]`} />
            <div className={`${BAR} mt-2 h-8 w-[64%] sm:h-11 lg:h-12 lg:w-[24rem]`} />
            <div className={`${SOFT} mt-4 h-4 w-full max-w-[520px] sm:mt-6 sm:h-5`} />
            <div className={`${SOFT} mt-2 h-4 w-2/3 max-w-[340px] sm:h-5`} />
            <div className="mt-6 h-14 max-w-[640px] rounded-2xl border border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900 sm:h-[60px]" />
            <div className="mt-5 flex flex-wrap gap-2 sm:mt-6">
              <div className={`${SOFT} h-8 w-14`} />
              {['w-48', 'w-28', 'w-36'].map((w) => <div key={w} className={`h-8 ${w} rounded-full bg-gray-100 dark:bg-gray-800`} />)}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <div className="grid grid-cols-3 gap-2.5">
              {rows(3).map((i) => <div key={i} className="h-[74px] rounded-2xl bg-gray-50 dark:bg-gray-800/60 sm:h-[82px]" />)}
            </div>
            <div className="flex flex-1 flex-col gap-3 rounded-[20px] border border-gray-200 bg-white p-4 dark:border-gray-800 dark:bg-gray-900 sm:p-5">
              <div className={`${BAR} h-4 w-44`} />
              {rows(2).map((i) => (
                <div key={i} className="flex items-center gap-3 py-1.5">
                  <div className="h-10 w-10 shrink-0 rounded-[10px] bg-gray-100 dark:bg-gray-800" />
                  <div className="flex-1">
                    <div className={`${BAR} h-4 w-32`} />
                    <div className={`${SOFT} mt-2 h-3.5 w-20 !rounded-full`} />
                  </div>
                  <div className={`${BAR} h-4 w-16`} />
                </div>
              ))}
              <div className={`${SOFT} mt-auto h-4 w-36`} />
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 pb-10 sm:px-6 lg:px-8">
        {/* Sectors */}
        <div className="pt-8 sm:pt-12">
          <Head wide />
          <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3 lg:grid-cols-4">
            <div className="h-[196px] rounded-[18px] bg-gray-300 dark:bg-gray-800 sm:col-span-2 lg:col-span-1 lg:row-span-3 lg:h-auto" />
            {rows(7).map((i) => (
              <div key={i} className={`${CARD} flex items-center gap-3.5 p-4 sm:p-[18px] ${i >= 5 ? 'hidden sm:flex' : ''}`}>
                <div className="h-10 w-10 shrink-0 rounded-xl bg-gray-100 dark:bg-gray-800" />
                <div>
                  <div className={`${BAR} h-4 w-24`} />
                  <div className={`${SOFT} mt-1.5 h-3.5 w-16`} />
                </div>
              </div>
            ))}
            <div className="h-[76px] rounded-[18px] border-[1.5px] border-dashed border-gray-300 dark:border-gray-700 sm:col-span-2" />
          </div>
        </div>

        {/* Hiring now */}
        <div className="mt-10 sm:mt-14">
          <Head />
          <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-2 lg:grid-cols-3">
            {rows(3).map((i) => (
              <div key={i} className={`${CARD} w-[84%] shrink-0 p-4 sm:w-auto sm:p-5`}>
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 shrink-0 rounded-[10px] bg-gray-100 dark:bg-gray-800" />
                  <div>
                    <div className={`${BAR} h-4 w-32`} />
                    <div className={`${SOFT} mt-1.5 h-3.5 w-24`} />
                  </div>
                </div>
                <div className="mt-4 h-9 rounded-xl bg-gray-50 dark:bg-gray-800/60" />
                <div className="mt-1.5 h-9 rounded-xl bg-gray-50 dark:bg-gray-800/60" />
                <div className="mt-4 flex justify-between border-t border-gray-100 pt-3 dark:border-gray-800">
                  <div className={`${SOFT} h-3.5 w-24`} />
                  <div className={`${SOFT} h-3.5 w-20`} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* By city and by funding stage */}
        <div className="mt-10 grid gap-5 sm:mt-14 lg:grid-cols-2">
          {rows(2).map((c) => (
            <div key={c} className="rounded-[20px] border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-950 sm:p-7">
              <div className={`${BAR} h-5 w-36`} />
              <div className={`${SOFT} mt-2 h-3.5 w-52`} />
              <div className="mt-6 space-y-5">
                {rows(6).map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <div className={`${SOFT} h-3.5 w-24`} />
                    <div className="h-1.5 flex-1 rounded-full bg-gray-100 dark:bg-gray-800" />
                    <div className={`${SOFT} h-3.5 w-10`} />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Newly added */}
        <div className="mt-10 sm:mt-14">
          <Head />
          <div className="flex gap-3 overflow-hidden sm:grid sm:grid-cols-2 lg:grid-cols-3">
            {rows(6).map((i) => (
              <div key={i} className={`${CARD} flex w-[82%] shrink-0 items-start gap-3 p-4 sm:w-auto`}>
                <div className="h-11 w-11 shrink-0 rounded-[10px] bg-gray-100 dark:bg-gray-800" />
                <div className="flex-1">
                  <div className={`${BAR} h-4 w-28`} />
                  <div className={`${SOFT} mt-2 h-3.5 w-full`} />
                  <div className={`${SOFT} mt-2 h-3 w-2/3`} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
