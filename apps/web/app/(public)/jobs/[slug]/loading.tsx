/**
 * What shows while a job page loads. It mirrors the real page in the same order and at the same width, so nothing
 * jumps when the job arrives: the breadcrumb; on the left the header card (logo, title, company, the key facts
 * strip with Apply at its end, the tags), the description, the skills and the apply card; on the right the company
 * card, more jobs at the company, the job info and the alerts card.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const SOFT = 'rounded bg-gray-100 dark:bg-gray-800/70';
const CARD = 'rounded-lg border border-gray-100 bg-white dark:border-gray-800 dark:bg-gray-900';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

export default function JobDetailLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading the job">
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-2">
        <div className={`${SOFT} h-3.5 w-10`} />
        <div className={`${SOFT} h-3.5 w-3`} />
        <div className={`${SOFT} h-3.5 w-14`} />
        <div className={`${SOFT} h-3.5 w-3`} />
        <div className={`${BAR} h-3.5 w-28`} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Header card */}
          <div className={`${CARD} p-5 sm:p-6`}>
            <div className="flex items-start gap-4">
              <div className="h-14 w-14 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
              <div className="min-w-0 flex-1">
                <div className={`${BAR} h-6 w-56 max-w-full sm:h-7`} />
                <div className={`${SOFT} mt-2 h-4 w-32`} />
              </div>
            </div>
            {/* Key facts, with the Apply button at the end of the strip (full width on phones) */}
            <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-4 border-t border-gray-100 pt-5 dark:border-gray-800">
              {rows(5).map((i) => (
                <div key={i} className={i > 2 ? 'hidden sm:block' : undefined}>
                  <div className={`${BAR} h-5 w-16`} />
                  <div className={`${SOFT} mt-1.5 h-3 w-14`} />
                </div>
              ))}
              <div className="h-11 w-full rounded-[10px] bg-gray-200 dark:bg-gray-800 sm:ml-auto sm:w-32" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {['w-24', 'w-28', 'w-20'].map((w) => <div key={w} className={`h-7 ${w} rounded-md bg-gray-100 dark:bg-gray-800`} />)}
            </div>
          </div>

          {/* Description */}
          <div className={`${CARD} p-5 sm:p-6`}>
            <div className={`${BAR} mb-4 h-5 w-36`} />
            <div className="space-y-2.5">
              {['w-full', 'w-full', 'w-5/6', 'w-full', 'w-3/4'].map((w, i) => <div key={i} className={`${SOFT} h-3.5 ${w}`} />)}
            </div>
            <div className={`${BAR} mb-3 mt-6 h-4 w-32`} />
            <div className="space-y-2.5">
              {['w-2/3', 'w-3/5', 'w-1/2'].map((w, i) => <div key={i} className={`${SOFT} h-3.5 ${w}`} />)}
            </div>
            <div className={`${BAR} mb-3 mt-6 h-4 w-40`} />
            <div className="space-y-2.5">
              {['w-1/2', 'w-3/5', 'w-2/5'].map((w, i) => <div key={i} className={`${SOFT} h-3.5 ${w}`} />)}
            </div>
          </div>

          {/* Skills */}
          <div className={`${CARD} p-5 sm:p-6`}>
            <div className={`${BAR} mb-4 h-5 w-32`} />
            <div className="flex flex-wrap gap-2">
              {['w-14', 'w-20', 'w-24', 'w-16', 'w-20'].map((w, i) => <div key={i} className={`h-8 ${w} rounded-full bg-gray-100 dark:bg-gray-800`} />)}
            </div>
          </div>

          {/* Apply, save and share */}
          <div className={`${CARD} p-5 sm:p-6`}>
            <div className={`${BAR} h-5 w-48`} />
            <div className={`${SOFT} mt-2 h-3.5 w-56`} />
            <div className="mt-4 flex items-center gap-3">
              <div className="h-10 w-32 rounded-md bg-gray-200 dark:bg-gray-800 sm:h-11" />
              <div className="h-10 w-10 rounded-md bg-gray-100 dark:bg-gray-800" />
              <div className="h-10 w-10 rounded-md bg-gray-100 dark:bg-gray-800" />
            </div>
          </div>
        </div>

        {/* Side column */}
        <div className="space-y-6">
          {/* Company */}
          <div className={`${CARD} p-5`}>
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 shrink-0 rounded-lg bg-gray-100 dark:bg-gray-800" />
              <div>
                <div className={`${BAR} h-5 w-32`} />
                <div className={`${SOFT} mt-1.5 h-3.5 w-28`} />
              </div>
            </div>
            <div className={`${SOFT} mt-4 h-3.5 w-44`} />
            <div className="mt-3 h-10 rounded-md bg-gray-200 dark:bg-gray-800" />
          </div>

          {/* More jobs at the company */}
          <div className={`${CARD} p-5`}>
            <div className="mb-4 flex items-center justify-between">
              <div className={`${BAR} h-5 w-40`} />
              <div className={`${SOFT} h-5 w-12 !rounded-full`} />
            </div>
            <div className="rounded-lg border border-gray-100 p-3 dark:border-gray-800">
              <div className={`${BAR} h-4 w-36`} />
              <div className={`${SOFT} mt-2 h-3 w-28`} />
            </div>
          </div>

          {/* Job info */}
          <div className={`${CARD} p-5`}>
            <div className={`${BAR} mb-4 h-5 w-20`} />
            <div className="space-y-3">
              {['w-40', 'w-44', 'w-36'].map((w, i) => <div key={i} className={`${SOFT} h-3.5 ${w}`} />)}
            </div>
            <div className={`${SOFT} mt-4 h-3 w-full`} />
            <div className={`${SOFT} mt-3 h-3.5 w-28`} />
          </div>

          {/* Job alerts by email */}
          <div className={`${CARD} p-5`}>
            <div className={`${BAR} h-5 w-36`} />
            <div className={`${SOFT} mt-2 h-3.5 w-full`} />
            <div className="mt-4 h-11 rounded-md bg-gray-100 dark:bg-gray-800" />
            <div className="mt-2 h-11 rounded-md bg-gray-200 dark:bg-gray-800" />
          </div>
        </div>
      </div>
    </div>
  );
}
