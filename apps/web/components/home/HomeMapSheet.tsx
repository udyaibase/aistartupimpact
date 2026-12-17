'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from '@/components/IntentLink';
import { ArrowRight, Maximize2, Minimize2, X } from 'lucide-react';
import type { MapData } from '@/components/india-ai/map-model';

// The full India AI map (zoom, layers, city lists). It is heavy, so it is fetched only when the sheet opens.
const RealIndiaMap = dynamic(() => import('@/components/india-ai/RealIndiaMap'), { ssr: false, loading: () => <Waiting /> });

function Waiting() {
  return <div role="status" aria-label="Loading the map" className="h-[60vh] animate-pulse rounded-lg bg-gray-100 dark:bg-gray-800" />;
}

type Size = 'half' | 'full';

/**
 * The India AI map, opened over the home page. On a phone it is a sheet from the bottom: half the screen first, so
 * the page stays in view, and the whole screen when the visitor drags the handle up or taps "Full screen". On a
 * larger screen it is a window in the middle with the same two sizes. Drag down, the close button, Escape, a tap
 * outside or the phone's back button close it.
 */
export default function HomeMapSheet({ city, layer, onClose }: { city: string | null; layer: string; onClose: () => void }) {
  const [size, setSize] = useState<Size>('half');
  const [data, setData] = useState<MapData | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ y: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    fetch('/api/india-ai/map-data', { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: MapData) => setData(d))
      .catch((e) => { if ((e as Error).name !== 'AbortError') setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  // The phone's back button closes the sheet instead of leaving the page: opening adds one step to the history,
  // and closing by any other way takes that step back.
  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (window.history.state?.homeMap) window.history.back(); else onClose();
  }, [onClose]);
  useEffect(() => {
    window.history.pushState({ ...(window.history.state ?? {}), homeMap: true }, '');
    const onPop = () => onClose();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, [close, onClose]);

  // Dragging the handle: up for the whole screen, down for half, down again to close.
  const onDragEnd = (y: number) => {
    const start = drag.current?.y;
    drag.current = null;
    if (start == null) return;
    const moved = y - start;
    if (moved < -40) setSize('full');
    else if (moved > 40) { if (size === 'full') setSize('half'); else close(); }
  };

  const full = size === 'full';
  const pageHref = city ? `/india-ai?city=${encodeURIComponent(city)}&layer=${layer}#map` : '/india-ai#map';

  return (
    <div className="fixed inset-0 z-modal">
      <div aria-hidden onClick={close} className="home-fade absolute inset-0 bg-gray-950/50" />
      <div role="dialog" aria-modal="true" aria-label="India AI map"
        style={{ height: full ? '100dvh' : '50dvh' }}
        className={`absolute inset-x-0 bottom-0 flex flex-col overflow-hidden bg-white shadow-2xl transition-[height,width,border-radius] duration-300 ease-out motion-reduce:transition-none dark:bg-gray-950
          lg:inset-x-auto lg:bottom-auto lg:left-1/2 lg:top-1/2 lg:-translate-x-1/2 lg:-translate-y-1/2
          ${full ? 'lg:!h-[100dvh] lg:w-screen lg:rounded-none' : 'rounded-t-2xl lg:!h-[82dvh] lg:w-[min(1180px,94vw)] lg:rounded-2xl'}`}>
        <div className="shrink-0 border-b border-gray-200 dark:border-gray-800">
          {/* The handle is a real button too: one tap switches between half and the whole screen. */}
          <button type="button" aria-label={full ? 'Make the map smaller' : 'Open the map on the whole screen'}
            onClick={() => setSize(full ? 'half' : 'full')}
            onPointerDown={(e) => { drag.current = { y: e.clientY }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
            onPointerUp={(e) => onDragEnd(e.clientY)} onPointerCancel={() => { drag.current = null; }}
            className="mx-auto flex h-6 w-full touch-none items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:hidden">
            <span aria-hidden className="h-1.5 w-10 rounded-full bg-gray-300 dark:bg-gray-700" />
          </button>
          <div className="flex items-center gap-2 px-3 pb-2 sm:px-4 lg:py-3">
            <h2 className="min-w-0 flex-1 truncate font-sora text-base font-bold text-gray-900 dark:text-white">India AI map</h2>
            <Link href={pageHref} className="hidden items-center gap-1 font-jakarta text-[13px] font-semibold text-gray-700 hover:text-brand dark:text-gray-300 sm:inline-flex">
              Open the full page <ArrowRight aria-hidden className="h-3.5 w-3.5" />
            </Link>
            <button type="button" onClick={() => setSize(full ? 'half' : 'full')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 font-jakarta text-[13px] font-semibold text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
              {full ? <Minimize2 aria-hidden className="h-4 w-4" /> : <Maximize2 aria-hidden className="h-4 w-4" />}
              {full ? 'Smaller' : 'Full screen'}
            </button>
            <button ref={closeRef} type="button" onClick={close} aria-label="Close the map"
              className="grid h-9 w-9 place-items-center rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800">
              <X aria-hidden className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4">
          {failed ? (
            <div className="grid h-full place-items-center text-center">
              <div>
                <p className="font-jakarta text-sm text-gray-600 dark:text-gray-300">The map didn&apos;t load.</p>
                <div className="mt-3 flex items-center justify-center gap-2">
                  <button type="button" onClick={() => setAttempt((n) => n + 1)}
                    className="h-10 rounded-lg bg-gray-900 px-4 font-jakarta text-sm font-semibold text-white dark:bg-white dark:text-gray-900">Try again</button>
                  <Link href={pageHref} className="inline-flex h-10 items-center rounded-lg border border-gray-200 px-4 font-jakarta text-sm font-semibold text-gray-700 dark:border-gray-700 dark:text-gray-300">Open the full page</Link>
                </div>
              </div>
            </div>
          ) : data ? (
            <RealIndiaMap data={data} initial={{ city, layer }} embedded />
          ) : (
            <Waiting />
          )}
        </div>
      </div>
    </div>
  );
}
