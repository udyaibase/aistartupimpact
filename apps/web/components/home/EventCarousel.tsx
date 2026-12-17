'use client';

import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * The large event slot on the homepage, showing a few events one at a time.
 *
 * It is a plain sideways scroller with snap points, so a finger swipe works with no script at all.
 * On top of that it moves to the next event every few seconds. It stops moving while the pointer or
 * keyboard focus is on it, for good once the visitor swipes or picks a dot themselves, and never
 * starts for people who have asked their device for less motion.
 */
export default function EventCarousel({ children, label }: { children: ReactNode; label: string }) {
  const slides = Children.toArray(children);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const count = slides.length;

  const go = useCallback((i: number, smooth = true) => {
    const el = track.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // Keep the dots in step with whatever is on screen, however it got there.
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const onScroll = () => setActive(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  // When the width changes (rotating a phone, resizing a window) line the current event back up exactly.
  const activeRef = useRef(0);
  useEffect(() => { activeRef.current = active; }, [active]);
  useEffect(() => {
    const onResize = () => go(activeRef.current, false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [go]);

  useEffect(() => {
    if (count < 2 || paused || stopped) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => { if (!document.hidden) go((active + 1) % count); }, 5000);
    return () => window.clearInterval(t);
  }, [active, count, paused, stopped, go]);

  return (
    <div role="group" aria-roledescription="carousel" aria-label={label} className="relative h-full"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
      <div ref={track} onTouchStart={() => setStopped(true)} onWheel={(e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) setStopped(true); }}
        className="flex h-full snap-x snap-mandatory overflow-x-auto scrollbar-hide">
        {slides.map((slide, i) => (
          <div key={i} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`} className="w-full shrink-0 snap-start">
            {slide}
          </div>
        ))}
      </div>
      {count > 1 && (
        <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-[16/9] items-end justify-center pb-3">
          <div className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-black/55 px-1.5 backdrop-blur-sm">
            {slides.map((_, i) => (
              <button key={i} type="button" aria-label={`Show event ${i + 1} of ${count}`} aria-current={i === active}
                onClick={() => { setStopped(true); go(i); }}
                className="relative grid h-7 w-6 place-items-center after:absolute after:inset-x-0 after:-inset-y-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
                <span className={`block h-1.5 rounded-full transition-all duration-300 motion-reduce:transition-none ${i === active ? 'w-5 bg-white' : 'w-1.5 bg-white/50'}`} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
