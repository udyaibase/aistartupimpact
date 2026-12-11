'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export interface ToolTab { id: string; label: string; seeAll?: { label: string; href: string }; panel: React.ReactNode }

/**
 * Several lists of tools in one place, one shown at a time. Every list is in the page the server sends (the
 * others are only hidden), so search engines and visitors without JavaScript still get all of them.
 */
export default function ToolTabs({ tabs, heading }: { tabs: ToolTab[]; heading: string }) {
  const [active, setActive] = useState(tabs[0]?.id);
  const base = useId();
  if (tabs.length === 0) return null;
  const current = tabs.find((t) => t.id === active) || tabs[0];

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = tabs.findIndex((t) => t.id === current.id);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    setActive(next.id);
    document.getElementById(`${base}-tab-${next.id}`)?.focus();
  };

  return (
    <section aria-label={heading} className="mt-10 sm:mt-12">
      <h2 className="sr-only">{heading}</h2>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div role="tablist" aria-label={heading} onKeyDown={onKey} className="-mx-1 flex min-w-0 gap-1 overflow-x-auto px-1 scrollbar-hide">
          {tabs.map((t) => {
            const on = t.id === current.id;
            return (
              <button
                key={t.id}
                id={`${base}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`${base}-panel-${t.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => setActive(t.id)}
                className={`min-h-[40px] shrink-0 whitespace-nowrap rounded-md px-3 text-sm font-semibold font-jakarta transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                  on ? 'bg-gray-100 dark:bg-gray-800 text-navy dark:text-white' : 'text-gray-500 dark:text-gray-400 hover:text-navy dark:hover:text-white'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        {current.seeAll && (
          <Link href={current.seeAll.href} className="inline-flex shrink-0 items-center gap-1 text-xs sm:text-sm font-semibold text-brand hover:underline font-jakarta">
            {current.seeAll.label} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        )}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`${base}-panel-${t.id}`} role="tabpanel" aria-labelledby={`${base}-tab-${t.id}`} hidden={t.id !== current.id}>
          {t.panel}
        </div>
      ))}
    </section>
  );
}
