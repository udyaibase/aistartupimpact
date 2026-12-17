'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { useHeadroomBar } from '@/hooks/useHeadroomBar';

/**
 * A list page's search bar (and, on mobile, its filter row), stuck under the site header like the startups and
 * tools bars: always visible on desktop; on smaller screens it slides away while scrolling down and returns on
 * scroll up. Used on /jobs and /events. Publishes where it ends as the CSS variable `topVar` so the page's desktop
 * filter sidebar can stick just below it.
 */
export default function StickySearchBar({ children, topVar }: { children: ReactNode; topVar: `--${string}` }) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const bar = useHeadroomBar(anchorRef, false);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(topVar, `${bar.headerOffset + el.offsetHeight + 16}px`);
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty(topVar); };
  }, [bar.headerOffset, topVar]);

  return (
    <>
      <div ref={anchorRef} aria-hidden className="h-0" />
      <div
        ref={barRef}
        style={{
          top: bar.headerOffset,
          transform: bar.hidden ? `translate3d(0, calc(-100% - ${bar.headerOffset}px), 0)` : 'translate3d(0, 0, 0)',
          transition: 'transform 360ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        className="sticky z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2 sm:py-3 will-change-transform motion-reduce:!transition-none"
      >
        {/* Full-bleed backdrop so the bar reads as one strip edge to edge */}
        <div
          aria-hidden
          // Once stuck, it also reaches up behind the floating site header, so the list does not show in a band above the bar.
          style={{ top: bar.stuck ? -bar.headerOffset : 0 }}
          className={`absolute bottom-0 -left-[100vw] -right-[100vw] -z-10 bg-page dark:bg-page-dark sm:bg-page/95 sm:dark:bg-page-dark/95 sm:backdrop-blur-md transition-shadow duration-300 ${
            bar.stuck ? 'shadow-[0_8px_16px_-12px_rgba(0,0,0,0.25)] border-b border-gray-200/70 dark:border-gray-800' : ''
          }`}
        />
        {/* Spacing between the bar's own rows only: the backdrop above is a child too, and spacing it pushed the
            search box 12px down. */}
        <div className="space-y-2 sm:space-y-3">{children}</div>
      </div>
    </>
  );
}
