'use client';

import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';

/**
 * The startup's own links in its page header, as round icons on the same line as Share and Follow.
 *
 * Only a few show as icons, so a startup that fills in every link doesn't crowd out Follow; the rest open from a
 * "+N" button as a named list. How many show depends on the room:
 *   phone:    all of them up to 3, otherwise the first 2 and "+N"
 *   computer: all of them up to 5, otherwise the first 4 and "+N"
 * Both are decided with CSS (the `md` breakpoint), so the page looks right before any script runs.
 *
 * `children` are the icon buttons, in order; `links` names each one in the same order (for the list).
 */
const PHONE = { all: 3, some: 2 };
const WIDE = { all: 5, some: 4 };

export default function SocialLinkRow({ children, links, className = '' }: { children: ReactNode; links: { label: string; url: string }[]; className?: string }) {
  const icons = Children.toArray(children);
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    // Hang the list from whichever edge of the button keeps it on screen.
    if (wrap.current) {
      const r = wrap.current.getBoundingClientRect();
      setAlignRight(r.left + 240 > window.innerWidth - 8 && r.right - 240 >= 8);
    }
    const outside = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  const n = icons.length;
  if (!n) return null;
  // Without a name for every icon there is nothing to list, so show them all.
  const named = links.length === n;
  const phoneShown = !named || n <= PHONE.all ? n : PHONE.some;
  const wideShown = !named || n <= WIDE.all ? n : WIDE.some;
  // Tailwind classes for "is this (index i) an icon / a list row" on each width.
  const iconClass = (i: number) => `${i < phoneShown ? 'block' : 'hidden'} ${i < wideShown ? 'md:block' : 'md:hidden'}`;
  const rowClass = (i: number) => `${i >= phoneShown ? 'block' : 'hidden'} ${i >= wideShown ? 'md:block' : 'md:hidden'}`;
  const first = Math.min(phoneShown, wideShown);

  return (
    <div className={`flex items-center gap-1.5 md:gap-2 ${className}`}>
      {icons.map((icon, i) => <div key={i} className={iconClass(i)}>{icon}</div>)}
      {first < n && (
        <div ref={wrap} className={`relative ${phoneShown < n ? 'block' : 'hidden'} ${wideShown < n ? 'md:block' : 'md:hidden'}`}>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-haspopup="true" aria-label="More links"
            className="flex h-9 w-9 md:h-10 md:w-10 items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-[13px] font-semibold font-jakarta text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors">
            <span className="md:hidden">+{n - phoneShown}</span>
            <span className="hidden md:inline">+{n - wideShown}</span>
          </button>
          {open && (
            <div className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full z-dropdown mt-2 w-60 max-w-[calc(100vw-2rem)] max-h-[50vh] overflow-y-auto overscroll-contain rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-1.5 shadow-xl font-jakarta`}>
              <p className="px-2.5 pb-1 pt-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">More links</p>
              <ul>
                {links.slice(first).map((link, k) => (
                  <li key={link.label} className={rowClass(first + k)}>
                    <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}
                      className="flex min-h-[44px] items-center justify-between gap-3 rounded-md px-2.5 text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800">
                      {link.label}
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
