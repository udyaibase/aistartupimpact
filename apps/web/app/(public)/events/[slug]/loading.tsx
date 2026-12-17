/**
 * What shows while an event page loads. It mirrors the real layout: the image card with the tags and title, the
 * detail cards and the sections under them, and on desktop the registration and host cards on the right.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const CARD = 'rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

/** One fact: an icon tile with two lines beside it. */
function Fact() {
  return (
    <div className="flex items-start gap-3 p-3.5 md:gap-3.5 md:p-4">
      <div className={`${BAR} h-9 w-9 shrink-0 !rounded-md md:h-10 md:w-10`} />
      <div className="flex-1">
        <div className={`${BAR} h-3.5 w-3/5`} />
        <div className={`${BAR} mt-2 h-3 w-2/5`} />
      </div>
    </div>
  );
}

export default function EventDetailLoading() {
  return (
    <div className="mx-auto max-w-[1080px] animate-pulse px-4 pb-28 pt-3 motion-reduce:animate-none sm:px-6 md:pb-20 md:pt-5" aria-busy="true" aria-label="Loading">
      {/* Breadcrumb */}
      <div className="mb-3 flex min-h-11 items-center gap-2 md:mb-5 md:min-h-0">
        <div className={`${BAR} h-3.5 w-10`} />
        <div className={`${BAR} h-3.5 w-16`} />
        <div className={`${BAR} h-3.5 w-40`} />
      </div>

      <div className="grid grid-cols-1 gap-6 md:gap-8 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start">
        <div className="flex min-w-0 flex-col gap-6 md:gap-8">
          {/* Image card: the 16:9 cover in its frame, then tags, title and subtitle */}
          <div className={`${CARD} overflow-hidden`}>
            <div className="m-1.5 mb-0 aspect-[16/9] rounded-[5px] bg-gray-200 dark:bg-gray-800" />
            <div className="flex flex-col gap-3 p-4 pt-3.5 md:p-6 md:pt-5">
              <div className="flex gap-1.5 md:gap-2">
                {rows(3).map((i) => <div key={i} className={`${BAR} h-6 w-20 !rounded-full md:h-5 md:w-16`} />)}
              </div>
              <div className={`${BAR} h-6 w-4/5 md:h-8 md:w-3/5`} />
              <div className={`${BAR} h-3.5 w-2/5`} />
            </div>
          </div>

          {/* Key details: one card with rows on phones, four cards from tablet up */}
          <div className={`${CARD} divide-y divide-gray-100 dark:divide-gray-800 md:hidden`}>
            {rows(2).map((i) => <Fact key={i} />)}
          </div>
          <div className="hidden grid-cols-2 gap-3 md:grid">
            {rows(4).map((i) => <div key={i} className={CARD}><Fact /></div>)}
          </div>

          {/* Phones: the host row and its two buttons */}
          <div className="md:hidden">
            <div className="flex items-center gap-3">
              <div className={`${BAR} h-11 w-11 shrink-0 !rounded-full`} />
              <div className="flex-1">
                <div className={`${BAR} h-3 w-16`} />
                <div className={`${BAR} mt-2 h-3.5 w-36`} />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {rows(2).map((i) => <div key={i} className={`${BAR} h-11 !rounded-md`} />)}
            </div>
          </div>
        </div>

        {/* Registration card and host card: beside the page on desktop, under the details on tablets */}
        <div className="hidden flex-col gap-4 md:flex lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className={`${CARD} flex flex-col gap-3.5 p-5`}>
            <div className="flex items-start justify-between">
              <div>
                <div className={`${BAR} h-3 w-20`} />
                <div className={`${BAR} mt-2.5 h-7 w-16`} />
              </div>
              <div className={`${BAR} h-11 w-11 !rounded-md`} />
            </div>
            <div className={`${BAR} h-3.5 w-4/5`} />
            <div className={`${BAR} h-3.5 w-3/5`} />
            <div className={`${BAR} h-3.5 w-1/3`} />
            <div className={`${BAR} mt-1 h-12 !rounded-md`} />
            <div className="grid grid-cols-2 gap-2.5">
              {rows(2).map((i) => <div key={i} className={`${BAR} h-11 !rounded-md`} />)}
            </div>
            <div className={`${BAR} mx-auto h-3 w-3/5`} />
          </div>
          <div className={`${CARD} flex flex-col gap-3 p-4`}>
            <div className={`${BAR} h-3 w-20`} />
            <div className="flex items-center gap-3">
              <div className={`${BAR} h-11 w-11 shrink-0 !rounded-full`} />
              <div className="flex-1">
                <div className={`${BAR} h-3.5 w-28`} />
                <div className={`${BAR} mt-2 h-3 w-24`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {rows(2).map((i) => <div key={i} className={`${BAR} h-11 !rounded-md`} />)}
            </div>
          </div>
        </div>

        {/* The rest: About, then a couple of sections */}
        <div className="flex min-w-0 flex-col gap-8 md:gap-10">
          <div>
            <div className={`${BAR} h-5 w-40`} />
            <div className="mt-4 flex flex-col gap-2.5">
              {rows(5).map((i) => <div key={i} className={`${BAR} h-3.5 ${i === 4 ? 'w-3/5' : 'w-full'}`} />)}
            </div>
          </div>
          <div>
            <div className={`${BAR} h-5 w-32`} />
            <div className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
              {rows(4).map((i) => <div key={i} className={`${CARD} h-12`} />)}
            </div>
          </div>
          <div>
            <div className={`${BAR} h-5 w-28`} />
            <div className={`${CARD} mt-4 divide-y divide-gray-100 dark:divide-gray-800`}>
              {rows(3).map((i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-4 md:px-5">
                  <div className={`${BAR} h-3.5 w-14 shrink-0`} />
                  <div className="flex-1">
                    <div className={`${BAR} h-3.5 w-2/5`} />
                    <div className={`${BAR} mt-2 h-3 w-1/4`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Phones: the price and Register bar at the bottom of the screen */}
      <div className="fixed inset-x-0 z-40 flex items-center gap-3.5 border-t border-gray-200 bg-white px-4 py-2.5 dark:border-gray-800 dark:bg-gray-950 md:hidden"
        style={{ bottom: 'calc(4.0625rem + env(safe-area-inset-bottom, 0px) + var(--cookie-banner-space, 0px))' }}>
        <div>
          <div className={`${BAR} h-5 w-12`} />
          <div className={`${BAR} mt-1.5 h-3 w-24`} />
        </div>
        <div className={`${BAR} h-12 flex-1 !rounded-md`} />
      </div>
    </div>
  );
}
