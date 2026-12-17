'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import { inrLabel } from '@/lib/funding/format';
import type { HomeCity } from '@/lib/home';
import HomeSearch from '@/components/home/HomeSearch';
import dynamic from 'next/dynamic';
import { Maximize2 } from 'lucide-react';

// The big map and its sheet are fetched only when a visitor opens them: the home page does not carry them.
const HomeMapSheet = dynamic(() => import('@/components/home/HomeMapSheet'), { ssr: false });

type Layer = 'jobs' | 'startups' | 'funding';

const LAYERS: Record<Layer, { name: string; legend: string; unit: string }> = {
  startups: { name: 'Startups', legend: 'AI startups', unit: 'startups' },
  funding: { name: 'Funding', legend: 'money raised, last 90 days', unit: 'raised, 90 days' },
  jobs: { name: 'Jobs', legend: 'open AI jobs', unit: 'open jobs' },
};
/** The order of the map's tabs: startups first (it opens on them), then funding, then jobs. */
const LAYER_ORDER = ['startups', 'funding', 'jobs'] as const;

/** "Mysuru, Mangaluru and 3 more": the nearby places a city's numbers include. */
function nearbyLine(names: string[]): string {
  if (names.length <= 3) return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/** The word after a count: "1 startup", not "1 startups". */
const unitOf = (layer: Layer, n: number) => (n === 1 ? LAYERS[layer].unit.replace('startups', 'startup').replace('jobs', 'job') : LAYERS[layer].unit);
const valueOf = (c: HomeCity, layer: Layer) => (layer === 'jobs' ? c.jobs : layer === 'startups' ? c.startups : c.fundingPaise);
const show = (layer: Layer, v: number) => (layer === 'funding' ? inrLabel(v) ?? '₹0' : v.toLocaleString('en-IN'));

/** Left/Right arrow keys move between the tabs of a tab list, as a screen-reader or keyboard user expects. */
function arrowKeys<T extends string>(order: readonly T[], current: T, pick: (next: T) => void) {
  return (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const next = order[(order.indexOf(current) + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length];
    pick(next);
    (e.currentTarget.querySelector(`[data-tab="${next}"]`) as HTMLElement | null)?.focus();
  };
}

/* The changing line under the headline. Search engines and screen readers get
   one fixed sentence; the moving words are for the eye only. */
const LINES = ['Find AI jobs', 'Discover AI startups', 'Explore AI tools', 'Join AI events', 'Track AI funding'];

function RotatingLine() {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => { if (!document.hidden) setI((n) => (n + 1) % LINES.length); }, 2600);
    return () => window.clearInterval(t);
  }, []);
  return (
    <span className="mt-2 block whitespace-nowrap text-[20px] leading-8 min-[375px]:text-[22px] sm:mt-3 sm:text-4xl sm:leading-[44px]">
      <span className="sr-only">Find AI jobs, startups, tools, events and funding in India.</span>
      <span aria-hidden className="block h-8 overflow-hidden sm:h-11">
        <span key={i} className="home-fade block">
          {LINES[i]} <span className="text-gray-400 dark:text-gray-500">in India</span>
        </span>
      </span>
    </span>
  );
}

/** On the server there is nothing to measure, and React warns about a layout effect there. */
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Where a city's label sits around its dot. */
function labelStyle(side: 'left' | 'right' | 'top', gap: number, dx: number): React.CSSProperties {
  if (side === 'left') return { right: `calc(50% + ${gap}px)` };
  if (side === 'right') return { left: `calc(50% + ${gap}px)` };
  return { left: '50%', bottom: `calc(50% + ${gap}px)`, transform: `translateX(calc(-50% + ${dx}px))` };
}

export default function HomeHero({ cities }: { cities: HomeCity[] }) {
  const id = useId();
  const layers = LAYER_ORDER.filter((l) => cities.some((c) => valueOf(c, l) > 0));
  const [layer, setLayer] = useState<Layer>(layers[0] ?? 'startups');
  const top = (l: Layer) => [...cities].sort((a, b) => valueOf(b, l) - valueOf(a, l));
  const [cityName, setCityName] = useState<string>(top(layers[0] ?? 'startups')[0]?.name ?? '');
  const hasMap = layers.length > 0;

  const ranked = top(layer).filter((c) => valueOf(c, layer) > 0);
  const max = Math.max(1, ...ranked.map((c) => valueOf(c, layer)));
  const labelled = new Set(ranked.slice(0, 5).map((c) => c.name));
  // A label sits to the right of its bubble, unless another bubble is close on that side or the map's edge is.
  const labelLeft = (c: HomeCity) => c.x > 60 || ranked.some((o) => o !== c && o.x > c.x && o.x - c.x < 16 && Math.abs(o.y - c.y) < 5);
  const city = cities.find((c) => c.name === cityName) ?? ranked[0] ?? cities[0];
  const others = layers.filter((l) => l !== layer);

  // Where each label really fits. The rule above only knows the map; it cannot know how wide a name is or how narrow
  // the screen is. On phones a western city next to another one (Mumbai beside Pune) got its label on the left, where
  // it ran off the card and was cut away. So after drawing, each label is measured against the card: it keeps its
  // preferred side if it fits there, takes the other side if not, and sits above its dot (nudged inside) as a last resort.
  const [mapOpen, setMapOpen] = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);
  const [placed, setPlaced] = useState<Record<string, { side: 'left' | 'right' | 'top'; dx: number }>>({});
  const labelKey = `${layer}|${cityName}|${ranked.map((c) => `${c.name}:${valueOf(c, layer)}`).join(',')}`;
  useIsoLayoutEffect(() => {
    const map = mapRef.current;
    const card = map?.parentElement;
    if (!map || !card) return;
    const measure = () => {
      const box = card.getBoundingClientRect();
      const lo = Math.max(box.left, 0) + 4;
      const hi = Math.min(box.right, document.documentElement.clientWidth) - 4;
      const next: typeof placed = {};
      map.querySelectorAll<HTMLElement>('[data-city-label]').forEach((el) => {
        const dot = el.parentElement!.getBoundingClientRect();
        const cx = dot.left + dot.width / 2;
        const w = el.offsetWidth;
        const gap = Number(el.dataset.gap) || 12;
        const fitsLeft = cx - gap - w >= lo;
        const fitsRight = cx + gap + w <= hi;
        const prefer = el.dataset.prefer === 'left' ? 'left' : 'right';
        const side = (prefer === 'left' ? fitsLeft : fitsRight) ? prefer : (prefer === 'left' ? fitsRight : fitsLeft) ? (prefer === 'left' ? 'right' : 'left') : 'top';
        // Above the dot the label is centred on it; dx slides it back inside when the dot is near an edge.
        const dx = side === 'top' ? Math.round(Math.max(lo - (cx - w / 2), 0) + Math.min(hi - (cx + w / 2), 0)) : 0;
        if (side !== prefer || dx !== 0) next[el.dataset.cityLabel!] = { side, dx };
      });
      setPlaced((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(card);
    return () => ro.disconnect();
  }, [labelKey]);
  // Opens the full India AI map on the same city and layer.
  const exploreHref = !city ? '/india-ai#map' : `/india-ai?city=${encodeURIComponent(city.name)}&layer=${layer}#map`;

  return (
    <section className="relative overflow-hidden border-b border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900/40">
      {/* A quiet dot grid behind the headline, the same motif as the dotted map. It fades out before the map card.
          Pure CSS: no image to download, and nothing for a screen reader. */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[560px] [background-image:radial-gradient(circle,rgb(17_24_39/0.13)_1px,transparent_1.5px)] [background-size:22px_22px] [background-position:center_top] [mask-image:radial-gradient(ellipse_80%_75%_at_50%_0%,#000_30%,transparent_78%)] [-webkit-mask-image:radial-gradient(ellipse_80%_75%_at_50%_0%,#000_30%,transparent_78%)] dark:[background-image:radial-gradient(circle,rgb(255_255_255/0.11)_1px,transparent_1.5px)]" />
      <div className="relative mx-auto max-w-7xl px-4 pb-8 pt-6 sm:px-6 sm:py-12 lg:px-8 lg:pb-14 lg:pt-10">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-3 py-1 font-jakarta text-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 sm:text-[13px]">
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-brand" />India&apos;s AI ecosystem, in one place
          </p>
          <h1 className="mt-3 font-sora font-bold tracking-tight text-gray-900 dark:text-white sm:mt-5">
            <span className="block text-[38px] leading-[1.04] sm:text-6xl sm:leading-[1] lg:text-[64px]">Where India<br className="lg:hidden" /> builds <span className="text-brand">AI.</span></span>
            <RotatingLine />
          </h1>
          <p className="mx-auto mt-3 max-w-[46ch] font-jakarta text-sm leading-normal text-gray-600 dark:text-gray-300 sm:mt-4 sm:text-lg sm:leading-relaxed">
            Jobs, startups, tools, events and funding. All free.
          </p>

          <HomeSearch onScope={(next) => { if ((next === 'jobs' || next === 'startups') && layers.includes(next)) setLayer(next); }} />

          <p className="mt-3 font-jakarta text-[13px] text-gray-600 dark:text-gray-300 sm:mt-5 sm:text-sm">
            Building an AI company?{' '}
            <Link href="/submit-startup" className="inline-flex min-h-[44px] items-center font-semibold text-gray-900 underline decoration-brand decoration-2 underline-offset-4 hover:text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white sm:min-h-0">
              List your startup free <span aria-hidden className="ml-1">→</span>
            </Link>
          </p>
        </div>

        {hasMap && city && (
          <div className="mx-auto mt-8 max-w-6xl rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900 sm:mt-9 sm:p-5 lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center lg:gap-x-10 lg:px-8 lg:py-6">
            <div className="flex flex-wrap items-center justify-between gap-3 lg:col-start-2 lg:self-end">
              <div>
                <h2 className="font-sora text-[15px] font-semibold text-gray-900 dark:text-white sm:text-base">AI across India</h2>
                <p className="font-jakarta text-xs text-gray-500 dark:text-gray-400">Tap a city</p>
              </div>
              {layers.length > 1 && (
                <div role="tablist" aria-label="Map shows" onKeyDown={arrowKeys(layers, layer, setLayer)} className="inline-flex rounded-lg bg-gray-100 p-1 dark:bg-gray-800">
                  {layers.map((l) => (
                    <button key={l} type="button" role="tab" data-tab={l} aria-selected={l === layer} tabIndex={l === layer ? 0 : -1} onClick={() => setLayer(l)}
                      className={`relative h-8 rounded-md px-3 font-jakarta text-[13px] font-medium after:absolute after:inset-x-0 after:-inset-y-1.5 after:content-[''] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                        l === layer ? 'bg-white text-gray-900 ring-1 ring-black/5 dark:bg-gray-950 dark:text-white' : 'text-gray-600 dark:text-gray-300'}`}>
                      {LAYERS[l].name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* A tap on the map itself (not on a city, which still picks that city) opens the big map. */}
            <div ref={mapRef} onClick={(e) => { if (!(e.target as HTMLElement).closest('button')) setMapOpen(true); }}
              className="relative mx-auto mt-2 cursor-zoom-in aspect-[563/630] w-full max-w-[300px] sm:max-w-[375px] lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:mt-0 lg:max-w-[480px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/home/india-dots.svg?v=2" alt="" width={563} height={630} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full dark:opacity-30" />
              {ranked.map((c) => {
                // The bubble's radius grows in step with the real count: a city with half the count gets half the radius.
                const value = valueOf(c, layer);
                const size = Math.round(14 + (value / max) * 42);
                // The halo is pinned to the exact middle of the tap target, so it stays centred on the dot even when it is larger than the target.
                const ring = { width: size, height: size, left: '50%', top: '50%', marginLeft: -size / 2, marginTop: -size / 2 };
                const selected = c.name === city.name;
                return (
                  <button key={c.name} type="button" onClick={() => setCityName(c.name)} aria-pressed={selected}
                    aria-label={`${c.name}: ${show(layer, valueOf(c, layer))} ${unitOf(layer, valueOf(c, layer))}`}
                    style={{ left: `${c.x}%`, top: `${c.y}%` }}
                    className={`group absolute grid h-11 w-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full focus:outline-none ${selected ? 'z-10' : ''}`}>
                    <span style={ring} className={`home-bubble absolute rounded-full ${selected ? 'home-bubble-on' : ''} group-focus-visible:ring-2 group-focus-visible:ring-gray-900 dark:group-focus-visible:ring-white`} />
                    {selected && <span aria-hidden style={ring} className="home-bubble-pulse absolute rounded-full" />}
                    <span className={`absolute rounded-full ring-2 ring-white transition-all duration-300 motion-reduce:transition-none dark:ring-gray-900 ${selected ? 'h-3 w-3 bg-brand' : 'h-2 w-2 bg-brand group-hover:h-2.5 group-hover:w-2.5'}`} />
                    {(selected || labelled.has(c.name)) && (
                      <span data-city-label={c.name} data-prefer={labelLeft(c) ? 'left' : 'right'} data-gap={Math.min(size / 2, 16) + 4}
                        style={labelStyle(placed[c.name]?.side ?? (labelLeft(c) ? 'left' : 'right'), Math.min(size / 2, 16) + 4, placed[c.name]?.dx ?? 0)}
                        className={`pointer-events-none absolute inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 font-jakarta text-[11px] font-semibold leading-4 ${
                          selected ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900' : 'border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-white'}`}>
                        {c.name}{layer !== 'funding' && <span className={selected ? 'text-white/70 dark:text-gray-500' : 'text-brand'}>{show(layer, value)}</span>}
                      </span>
                    )}
                  </button>
                );
              })}
              <p className="absolute bottom-0 left-0 font-jakarta text-xs text-gray-500 dark:text-gray-400">Bigger bubble, more {LAYERS[layer].legend}</p>
              <button type="button" onClick={() => setMapOpen(true)} aria-haspopup="dialog"
                className="absolute bottom-0 right-0 z-20 inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-2.5 font-jakarta text-xs font-semibold text-gray-700 transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
                <Maximize2 aria-hidden className="h-3.5 w-3.5" /> Expand<span className="sr-only"> the map</span>
              </button>
            </div>

            {ranked.length > 1 && (
              <ol aria-label={`Top cities by ${LAYERS[layer].legend}`} className="mt-4 hidden divide-y divide-gray-100 dark:divide-gray-800 lg:col-start-2 lg:block">
                {ranked.slice(0, 5).map((c, i) => (
                  <li key={c.name}>
                    <button type="button" onClick={() => setCityName(c.name)} aria-pressed={c.name === city.name}
                      className={`flex h-11 w-full items-center gap-3 rounded-md px-2 text-left font-jakarta text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                        c.name === city.name ? 'bg-gray-50 dark:bg-gray-800' : 'hover:bg-gray-50 dark:hover:bg-gray-800/60'}`}>
                      <span className="w-4 text-xs text-gray-400">{i + 1}</span>
                      <span className="flex-1 font-semibold text-gray-900 dark:text-white">{c.name}</span>
                      <span className="text-gray-600 dark:text-gray-300">{show(layer, valueOf(c, layer))} <span className="text-xs text-gray-400">{unitOf(layer, valueOf(c, layer)).split(',')[0]}</span></span>
                    </button>
                  </li>
                ))}
              </ol>
            )}

            <div aria-live="polite" className="mt-3 lg:col-start-2 lg:self-start flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-gray-200 bg-white px-4 py-3 dark:border-gray-700 dark:bg-gray-800/50">
              <div className="min-w-[120px] flex-1">
                <h3 className="flex items-center gap-2 font-sora text-sm font-semibold text-gray-900 dark:text-white">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-brand ring-4 ring-brand/15" />{city.name}
                </h3>
                <p className="mt-1 font-sora text-2xl font-bold leading-none tracking-tight text-gray-900 dark:text-white">{show(layer, valueOf(city, layer))}</p>
                <p className="mt-1 font-jakarta text-xs text-gray-500 dark:text-gray-400">
                  {unitOf(layer, valueOf(city, layer))}{ranked.some((c) => c.name === city.name) ? ` · #${ranked.findIndex((c) => c.name === city.name) + 1}` : ''}
                </p>
                {city.includes && city.includes.length > 0 && (
                  <p className="mt-1 font-jakarta text-xs text-gray-500 dark:text-gray-400" title={city.includes.join(', ')}>Includes {nearbyLine(city.includes)}</p>
                )}
              </div>
              {others.map((l) => (
                <div key={l}>
                  <p className="font-sora text-base font-semibold text-gray-900 dark:text-white">{show(l, valueOf(city, l))}</p>
                  <p className="font-jakarta text-xs text-gray-500 dark:text-gray-400">{unitOf(l, valueOf(city, l))}</p>
                </div>
              ))}
              <Link href={exploreHref} className="inline-flex h-11 items-center justify-center rounded-md bg-gray-900 px-3.5 max-sm:w-full font-jakarta text-[13px] font-semibold text-white transition-colors hover:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200">
                Explore {city.name} <span aria-hidden className="ml-1">→</span>
              </Link>
            </div>
          </div>
        )}
      </div>
      {mapOpen && <HomeMapSheet city={city?.name ?? null} layer={layer} onClose={() => setMapOpen(false)} />}
    </section>
  );
}
