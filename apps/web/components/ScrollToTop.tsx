'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowUp } from 'lucide-react';

/** Only the AI Tools and AI Startups pages, where the lists are long. Every other page goes without the arrow. */
export const showsScrollToTop = (path: string | null) => /^\/(tools|startups)(\/|$)/.test(path ?? '');

export default function ScrollToTop() {
  const on = showsScrollToTop(usePathname());
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!on) { setVisible(false); return; }
    const onScroll = () => setVisible(window.scrollY > 400);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [on]);

  if (!on) return null;
  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className={`fixed right-4 bottom-[calc(var(--bottom-nav-h)+1rem)] lg:bottom-6 z-[100] w-10 h-10 rounded-full bg-navy-800 dark:bg-gray-700 text-white shadow-lg flex items-center justify-center transition-all duration-300 hover:bg-brand ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
      }`}
      aria-label="Scroll to top"
    >
      <ArrowUp className="w-5 h-5" />
    </button>
  );
}
