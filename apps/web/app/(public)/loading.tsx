/**
 * What shows while the homepage loads. It mirrors the real page section by section, in the same order and at the
 * sizes measured from the live page (phone and desktop), so nothing jumps when the content arrives:
 * hero (label, headline, search, map card), numbers strip, the ecosystem diagram, jobs, events, tools,
 * startups and funding, founder stories, tools for founders, and the closing card.
 */

const BAR = 'rounded bg-gray-200 dark:bg-gray-800';
const WRAP = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const SECTION = `${WRAP} pt-9 sm:pt-16`;
const CARD = 'rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900';
const LINE = 'border-gray-100 dark:border-gray-800';
const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

/**
 * The centred small red line, heading and description above each section. On phones most descriptions wrap to a
 * second line (`wrap`), and the longest heading wraps too (`tall`).
 */
function Head({ eyebrow = true, wrap = true, tall = false }: { eyebrow?: boolean; wrap?: boolean; tall?: boolean }) {
  return (
    <div className="mx-auto mb-5 flex max-w-3xl flex-col items-center sm:mb-8">
      {eyebrow && <div className="mb-2 h-3.5 w-24 rounded bg-brand/20 sm:mb-3 sm:h-4" />}
      <div className={`${BAR} h-[26px] w-60 sm:h-11 sm:w-[26rem]`} />
      {tall && <div className={`${BAR} mt-1.5 h-[22px] w-36 sm:hidden`} />}
      <div className={`${BAR} mt-2.5 h-3.5 w-72 max-w-full sm:mt-5 sm:h-5 sm:w-[30rem]`} />
      {wrap && <div className={`${BAR} mt-1.5 h-3.5 w-44 sm:hidden`} />}
    </div>
  );
}

/** The centred "See all …" link under a section. */
function More() {
  return <div className="mt-4 flex h-11 items-center justify-center sm:mt-5"><div className={`${BAR} h-4 w-40`} /></div>;
}

export default function HomeLoading() {
  return (
    <div className="animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Loading">
      {/* ── Hero ── */}
      <section className="border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900/40">
        <div className="mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6 sm:py-12 lg:px-8 lg:pb-14 lg:pt-10">
          <div className="mx-auto flex max-w-3xl flex-col items-center">
            {/* "India's AI ecosystem, in one place" label */}
            <div className="h-[26px] w-60 rounded-full border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900" />
            {/* Headline (two lines on phones, one on desktop) and the changing line under it */}
            <div className={`${BAR} mt-5 h-9 w-56 sm:h-16 sm:w-[34rem]`} />
            <div className={`${BAR} mt-2 h-9 w-44 sm:hidden`} />
            <div className={`${BAR} mt-2.5 h-6 w-60 sm:mt-4 sm:h-10 sm:w-80`} />
            {/* Description */}
            <div className={`${BAR} mt-4 h-3.5 w-72 sm:mt-5 sm:h-5 sm:w-[30rem]`} />
            <div className={`${BAR} mt-2 h-3.5 w-48 sm:mt-3 sm:h-5 sm:w-72`} />
            {/* Search box: the input line, then the five chips and the round send button */}
            <div className="mt-6 w-full max-w-2xl rounded-2xl border-2 border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-900 min-h-[108px] sm:mt-8 sm:min-h-[118px] sm:p-[18px]">
              <div className="flex items-center gap-3">
                <div className={`${BAR} h-5 w-5 !rounded-full`} />
                <div className={`${BAR} h-4 w-48`} />
              </div>
              <div className="mt-3.5 flex items-center gap-2 sm:mt-4">
                {rows(5).map((i) => <div key={i} className={`${BAR} h-8 !rounded-full ${i === 0 ? 'w-10' : 'w-16'} ${i > 3 ? 'max-sm:hidden' : ''}`} />)}
                <div className={`${BAR} ml-auto h-9 w-9 !rounded-full`} />
              </div>
            </div>
            {/* "Building an AI company? List your startup free" */}
            <div className="mt-5 flex h-11 w-full flex-col items-center justify-center gap-1.5 sm:h-5">
              <div className={`${BAR} h-4 w-64 max-w-full sm:h-5 sm:w-72`} />
              <div className={`${BAR} h-4 w-40 sm:hidden`} />
            </div>
          </div>

          {/* Map card: heading and tabs, the map, the city list (desktop) and the chosen city's panel */}
          <div className={`${CARD} mx-auto mt-8 max-w-6xl min-h-[688px] p-4 sm:mt-9 sm:p-5 lg:min-h-[587px] lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-x-8`}>
            <div className="lg:col-start-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className={`${BAR} h-5 w-36`} />
                  <div className={`${BAR} mt-2 h-3 w-20`} />
                </div>
                <div className={`${BAR} h-10 w-56 !rounded-lg`} />
              </div>
            </div>
            <div className={`${BAR} mx-auto mt-2 aspect-[563/630] w-full max-w-[300px] !rounded-lg sm:max-w-[375px] lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:max-w-[480px]`} />
            <div className={`mt-4 hidden divide-y lg:col-start-2 lg:block ${LINE} divide-gray-100 dark:divide-gray-800`}>
              {rows(3).map((i) => (
                <div key={i} className="flex items-center gap-3 py-3">
                  <div className={`${BAR} h-4 w-4`} />
                  <div className={`${BAR} h-4 w-28`} />
                  <div className={`${BAR} ml-auto h-4 w-20`} />
                </div>
              ))}
            </div>
            <div className={`mt-3 rounded-lg border p-4 lg:col-start-2 lg:self-start ${LINE}`}>
              <div className={`${BAR} h-4 w-28`} />
              <div className="mt-3 flex items-end justify-between">
                <div>
                  <div className={`${BAR} h-7 w-10`} />
                  <div className={`${BAR} mt-2 h-3 w-24`} />
                </div>
                <div className={`${BAR} h-8 w-16`} />
                <div className={`${BAR} h-8 w-20 max-lg:hidden`} />
              </div>
              <div className={`${BAR} mt-4 h-11 w-full !rounded-lg lg:w-44`} />
            </div>
          </div>
        </div>
      </section>

      {/* ── Numbers strip: five tiles, three over two on a phone ── */}
      <section className={`${WRAP} pt-5 sm:pt-8`}>
        <div className="grid grid-cols-6 gap-px overflow-hidden rounded-lg border border-gray-200 bg-gray-200 dark:border-gray-800 dark:bg-gray-800 lg:grid-cols-5">
          {rows(5).map((i) => (
            <div key={i} className={`${i < 3 ? 'col-span-2' : 'col-span-3'} flex h-[67px] flex-col items-center justify-center gap-2 bg-white px-2 dark:bg-gray-900 sm:h-[88px] lg:col-span-1`}>
              <div className={`${BAR} h-6 w-14 sm:h-7`} />
              <div className={`${BAR} h-3 w-20`} />
            </div>
          ))}
        </div>
      </section>

      {/* ── One ecosystem: people on the left, the ring in the middle, companies on the right ── */}
      <section className={SECTION}>
        <Head tall />
        <div className={`${CARD} grid min-h-[951px] content-center gap-6 p-4 sm:p-6 lg:min-h-[462px] lg:grid-cols-[1fr_minmax(0,1.1fr)_1fr] lg:items-center`}>
          {rows(3).map((col) => col === 1 ? (
            <div key={col} className="mx-auto grid aspect-square w-full max-w-[300px] place-items-center rounded-full border border-dashed border-gray-200 dark:border-gray-800">
              <div className={`${BAR} h-28 w-28 !rounded-full`} />
            </div>
          ) : (
            <div key={col} className="flex flex-col gap-2.5">
              <div className={`${BAR} h-3 w-24`} />
              {rows(3).map((i) => (
                <div key={i} className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 sm:px-3.5 sm:py-3 ${LINE}`}>
                  <div className={`${BAR} h-10 w-10 shrink-0 !rounded-lg`} />
                  <div className="flex-1">
                    <div className={`${BAR} h-4 w-2/3`} />
                    <div className={`${BAR} mt-2 h-3 w-1/2`} />
                  </div>
                </div>
              ))}
              <div className="h-3 w-32 rounded bg-brand/20" />
            </div>
          ))}
        </div>
      </section>

      {/* ── Latest AI startup jobs: six rows, then the email strip ── */}
      <section className={SECTION}>
        <Head />
        <div className={`${CARD} divide-y divide-gray-100 overflow-hidden dark:divide-gray-800`}>
          {rows(6).map((i) => (
            <div key={i} className="flex h-[93px] items-center gap-3 px-4 sm:h-[86px] sm:px-5">
              <div className={`${BAR} h-11 w-11 shrink-0 !rounded-lg`} />
              <div className="min-w-0 flex-1">
                <div className={`${BAR} h-4 w-3/5 sm:w-1/4`} />
                <div className={`${BAR} mt-2.5 h-3 w-4/5 sm:w-1/3`} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-2">
                <div className={`${BAR} h-4 w-20 sm:w-24`} />
                <div className={`${BAR} h-3 w-12`} />
              </div>
              <div className={`${BAR} h-4 w-4 max-sm:hidden`} />
            </div>
          ))}
          <div className="flex flex-col gap-3 bg-gray-50 px-4 py-4 dark:bg-gray-800/40 sm:h-[72px] sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-0">
            <div className="flex items-center gap-3">
              <div className={`${BAR} h-10 w-10 shrink-0 !rounded-lg`} />
              <div>
                <div className={`${BAR} h-4 w-40`} />
                <div className={`${BAR} mt-2 h-3 w-48`} />
              </div>
            </div>
            <div className={`${BAR} h-11 w-full !rounded-lg sm:w-36`} />
          </div>
        </div>
        <More />
      </section>

      {/* ── Upcoming AI events: the large slot and the list share one card ── */}
      <section className={SECTION}>
        <Head />
        <div className={`${CARD} grid min-h-[893px] overflow-hidden lg:min-h-[585px] lg:grid-cols-2`}>
          <div className="flex flex-col">
            <div className="aspect-[16/9] w-full bg-gray-200 dark:bg-gray-800" />
            <div className="px-4 pb-4 pt-4 sm:px-6 sm:pt-5">
              <div className="h-3 w-20 rounded bg-brand/20" />
              <div className={`${BAR} mt-2.5 h-6 w-3/4 sm:h-7`} />
            </div>
            <div className={`grid grid-cols-3 divide-x border-y ${LINE} divide-gray-100 dark:divide-gray-800`}>
              {rows(3).map((i) => (
                <div key={i} className="px-4 py-3 sm:px-6">
                  <div className={`${BAR} h-2.5 w-10`} />
                  <div className={`${BAR} mt-2 h-4 w-20 max-w-full`} />
                </div>
              ))}
            </div>
            <div className="mt-auto flex items-center justify-between gap-4 px-4 py-4 sm:px-6">
              <div>
                <div className={`${BAR} h-5 w-28`} />
                <div className={`${BAR} mt-2 h-1 w-44 !rounded-full`} />
              </div>
              <div className="h-10 w-28 rounded-lg bg-brand/25" />
            </div>
          </div>
          <div className={`flex flex-col border-t lg:border-l lg:border-t-0 border-gray-200 dark:border-gray-800`}>
            <div className="flex-1 divide-y divide-gray-100 dark:divide-gray-800 lg:grid lg:auto-rows-fr">
              {rows(5).map((i) => (
                <div key={i} className="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
                  <div className="h-12 w-11 shrink-0 rounded-lg bg-gray-300 dark:bg-gray-700" />
                  <div className="min-w-0 flex-1">
                    <div className="h-2.5 w-16 rounded bg-brand/20" />
                    <div className={`${BAR} mt-2 h-4 w-3/4`} />
                    <div className={`${BAR} mt-2 h-3 w-1/2`} />
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <div className={`${BAR} h-4 w-12`} />
                    <div className={`${BAR} h-3 w-16`} />
                  </div>
                </div>
              ))}
            </div>
            <div className={`flex h-11 items-center justify-center border-t bg-gray-50 dark:bg-gray-800/40 ${LINE}`}>
              <div className={`${BAR} h-3.5 w-64 max-w-[80%]`} />
            </div>
          </div>
        </div>
        <More />
      </section>

      {/* ── Popular AI tools: categories (side on desktop, strip on phones) and the tool cells ── */}
      <section className={SECTION}>
        <Head />
        <div className={`${CARD} grid min-h-[287px] overflow-hidden lg:min-h-[635px] lg:grid-cols-[276px_minmax(0,1fr)]`}>
          <div className="flex flex-col border-b border-gray-200 bg-gray-50/70 dark:border-gray-800 dark:bg-gray-950/40 lg:border-b-0 lg:border-r">
            <div className={`${BAR} mx-4 mt-4 h-3 w-28 max-lg:hidden`} />
            <div className="flex gap-1.5 overflow-hidden p-2 lg:flex-col lg:gap-0.5 lg:p-3 lg:pt-2">
              {rows(9).map((i) => (
                <div key={i} className={`flex h-11 shrink-0 items-center gap-2.5 rounded-lg pl-1.5 pr-3 lg:pr-2 ${i === 0 ? 'bg-gray-300 dark:bg-gray-700' : 'max-lg:border max-lg:border-gray-200 max-lg:bg-white max-lg:dark:border-gray-700 max-lg:dark:bg-gray-900'} ${i > 2 ? 'max-lg:hidden' : ''}`}>
                  <div className={`${BAR} h-8 w-8 shrink-0 !rounded-md`} />
                  <div className={`${BAR} h-3.5 w-20`} />
                  <div className={`${BAR} ml-auto h-5 w-7 !rounded-full max-lg:hidden`} />
                </div>
              ))}
            </div>
            <div className={`mt-auto flex h-12 items-center justify-between border-t border-gray-200 px-4 dark:border-gray-800 max-lg:hidden`}>
              <div className={`${BAR} h-3.5 w-24`} />
              <div className={`${BAR} h-4 w-4`} />
            </div>
          </div>
          <div className="min-w-0 max-sm:p-4">
            <div className="grid h-full gap-px sm:grid-cols-2 sm:bg-gray-100 sm:dark:bg-gray-800 xl:grid-cols-3">
              {rows(9).map((i) => (
                <div key={i} className={`flex flex-col gap-2.5 bg-white p-4 dark:bg-gray-900 max-sm:rounded-lg max-sm:border max-sm:border-gray-200 max-sm:dark:border-gray-800 sm:p-5 ${i > 0 ? 'max-sm:hidden' : ''} ${i === 8 ? 'sm:max-xl:hidden' : ''}`}>
                  <div className="flex items-center justify-between">
                    <div className={`${BAR} h-10 w-10 !rounded-lg`} />
                    <div className={`${BAR} h-4 w-10`} />
                  </div>
                  <div className={`${BAR} mt-1 h-[18px] w-2/3`} />
                  <div className={`${BAR} h-3.5 w-full`} />
                  <div className={`${BAR} h-3.5 w-3/5 max-sm:hidden`} />
                  <div className={`mt-auto flex justify-between border-t pt-3 ${LINE}`}>
                    <div className={`${BAR} h-3.5 w-14`} />
                    <div className={`${BAR} h-3.5 w-16`} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <More />
      </section>

      {/* ── Startups and funding: the startup list beside the funding chart ── */}
      <section className={SECTION}>
        <Head wrap={false} />
        <div className="grid gap-4 lg:grid-cols-2">
          <div className={`${CARD} flex h-[314px] flex-col p-4 sm:h-[400px] sm:p-5`}>
            <div className={`${BAR} h-5 w-28`} />
            <div className={`${BAR} mt-2 h-3.5 w-48`} />
            <div className={`mt-4 divide-y rounded-lg border ${LINE} divide-gray-100 dark:divide-gray-800`}>
              {rows(3).map((i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-3 sm:py-4">
                  <div className={`${BAR} h-9 w-9 shrink-0 !rounded-lg`} />
                  <div className="flex-1">
                    <div className={`${BAR} h-4 w-32`} />
                    <div className={`${BAR} mt-2 h-3 w-24`} />
                  </div>
                  <div className={`${BAR} h-6 w-16 !rounded-full`} />
                </div>
              ))}
            </div>
            <div className={`${BAR} mt-auto h-4 w-32`} />
          </div>
          <div className={`${CARD} flex h-[344px] flex-col p-4 sm:h-[400px] sm:p-5`}>
            <div className={`${BAR} h-5 w-24`} />
            <div className={`${BAR} mt-2 h-3.5 w-52`} />
            <div className={`mt-4 flex flex-1 flex-col rounded-lg border p-4 ${LINE}`}>
              <div className={`${BAR} h-2.5 w-24`} />
              <div className={`${BAR} mt-2.5 h-8 w-32`} />
              <div className={`${BAR} mt-2 h-3.5 w-56 max-w-full`} />
              <div className="mt-auto flex items-end gap-2">
                {[18, 6, 10, 26, 64, 8, 6, 12].map((h, i) => <div key={i} className={`flex-1 rounded-sm ${i === 4 ? 'bg-brand/25' : 'bg-gray-200 dark:bg-gray-800'}`} style={{ height: h }} />)}
              </div>
            </div>
            <div className={`${BAR} mt-4 h-4 w-32`} />
          </div>
        </div>
      </section>

      {/* ── Founder stories: six compact cells in one card (four on phones) ── */}
      <section className={SECTION}>
        <Head wrap={false} />
        <div className={`${CARD} overflow-hidden`}>
          <div className="-mb-px -mr-px grid md:grid-cols-2 xl:grid-cols-3">
            {rows(6).map((i) => (
              <div key={i} className={`flex min-h-[128px] items-start gap-3 border-b border-r p-2.5 sm:min-h-[148px] sm:gap-3.5 sm:p-3 ${LINE} ${i > 3 ? 'max-sm:hidden' : ''}`}>
                <div className={`${BAR} aspect-[3/2] w-[132px] shrink-0 !rounded-md lg:w-[180px]`} />
                <div className="min-w-0 flex-1 py-0.5 pr-1.5">
                  <div className="h-3 w-28 max-w-full rounded bg-brand/20" />
                  <div className={`${BAR} mt-2 h-4 w-full`} />
                  <div className={`${BAR} mt-1.5 h-4 w-3/4`} />
                  <div className={`${BAR} mt-2.5 h-3 w-full`} />
                  <div className={`${BAR} mt-1.5 h-3 w-2/3`} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <More />
      </section>

      {/* ── Tools for founders: heading, the three portal tabs, then the panel ── */}
      <section className={SECTION}>
        <Head eyebrow={false} />
        <div className="mx-auto flex h-12 w-full max-w-md items-center gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800 sm:w-[26rem]">
          {rows(3).map((i) => <div key={i} className={`h-full flex-1 rounded-lg ${i === 0 ? 'bg-white dark:bg-gray-900' : ''}`} />)}
        </div>
        <div className={`${CARD} mt-4 grid min-h-[338px] content-center gap-8 p-4 sm:mt-6 sm:p-8 lg:min-h-[501px] lg:grid-cols-2 lg:p-10`}>
          <div>
            <div className="h-3.5 w-10 rounded bg-brand/20" />
            <div className={`${BAR} mt-3 h-7 w-4/5 sm:h-9`} />
            <div className={`${BAR} mt-3 h-4 w-full`} />
            <div className="mt-5 flex flex-col gap-3.5">
              {rows(3).map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className={`${BAR} h-9 w-9 shrink-0 !rounded-lg`} />
                  <div className="flex-1">
                    <div className={`${BAR} h-4 w-3/5`} />
                    <div className={`${BAR} mt-2 h-3 w-4/5 max-sm:hidden`} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-6 h-12 w-full rounded-lg bg-brand/25 sm:w-48" />
          </div>
          <div className={`hidden rounded-lg border p-5 lg:block ${LINE}`}>
            <div className={`${BAR} h-3 w-40`} />
            <div className="mt-4 flex items-center gap-3">
              <div className={`${BAR} h-11 w-11 !rounded-lg`} />
              <div className="flex-1">
                <div className={`${BAR} h-4 w-40`} />
                <div className={`${BAR} mt-2 h-3 w-28`} />
              </div>
              <div className={`${BAR} h-12 w-12 !rounded-full`} />
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {rows(2).map((i) => <div key={i} className={`${BAR} h-20 !rounded-lg`} />)}
            </div>
            <div className={`${BAR} mt-3 h-20 !rounded-lg`} />
            <div className={`${BAR} mt-4 h-4 w-44`} />
          </div>
        </div>
      </section>

      {/* ── Closing card: dark, with the two boxes ── */}
      <section className={`${SECTION} pb-10 sm:pb-16`}>
        <div className="flex min-h-[515px] flex-col justify-center rounded-lg bg-gray-900 px-4 py-5 dark:bg-gray-800 sm:min-h-[418px] sm:px-10 sm:py-12">
          <div className="mx-auto h-7 w-72 max-w-full rounded bg-gray-700 sm:h-10 sm:w-[28rem]" />
          <div className="mx-auto mt-3 h-4 w-48 rounded bg-gray-700" />
          <div className="mt-6 grid gap-4 sm:mt-8 lg:grid-cols-2">
            {rows(2).map((i) => (
              <div key={i} className="rounded-lg border border-gray-700 bg-gray-800 p-3.5 dark:bg-gray-900 sm:p-6">
                <div className="flex items-center gap-3">
                  <div className="h-9 w-9 rounded-lg bg-gray-700" />
                  <div className="h-3.5 w-32 rounded bg-gray-700" />
                </div>
                <div className="mt-4 h-5 w-48 rounded bg-gray-700" />
                <div className="mt-2.5 h-3.5 w-64 max-w-full rounded bg-gray-700" />
                <div className={`mt-5 h-11 w-full rounded-lg sm:h-12 ${i === 0 ? 'bg-gray-600' : 'bg-brand/40'}`} />
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
