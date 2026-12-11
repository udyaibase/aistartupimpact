'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Languages } from 'lucide-react';

export interface LanguageOption { code: string; name: string; english: string }

/** The drop-down behind LanguagePicker: a button showing the current language, opening a list of all of them. */
export default function LanguageMenu({ options, current }: { options: LanguageOption[]; current: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const active = options.find((o) => o.code === current) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  return (
    <div ref={box} dir="ltr" lang="en" className="not-prose relative inline-block mb-6">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Language: ${active.code === 'en' ? 'English' : active.english}. Choose another language`}
        className="inline-flex items-center gap-2 rounded-lg border border-gray-300 dark:border-white/15 bg-white dark:bg-white/[0.04] px-3 py-2 text-sm font-semibold text-navy dark:text-white hover:border-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Languages className="h-4 w-4 text-brand" aria-hidden="true" />
        <span lang={active.code}>{active.name}</span>
        <ChevronDown className={`h-4 w-4 text-gray-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <ul className="absolute left-0 z-30 mt-2 w-64 max-h-80 overflow-y-auto rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#15151c] p-1 shadow-xl">
          {options.map((o) => {
            const isCurrent = o.code === current;
            return (
              <li key={o.code}>
                <Link
                  href={o.code === 'en' ? '/privacy' : `/privacy/${o.code}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={() => setOpen(false)}
                  className={`flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                    isCurrent ? 'bg-brand/10 text-navy dark:text-white' : 'text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-white/5'
                  }`}
                >
                  <span lang={o.code} className="font-semibold">{o.name}</span>
                  <span className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                    {o.english}
                    {isCurrent && <Check className="h-3.5 w-3.5 text-brand" aria-hidden="true" />}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
