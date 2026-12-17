'use client';

import { useState } from 'react';

/**
 * The "Verified founder" mark: this person confirmed an email address at their company. A solid green shield with a white tick
 * (green being the usual colour for "checked and trusted"), icon only, straight after the name. A different shape and colour from the blue round "Domain verified" seal that
 * belongs to a company (components/VerifiedBadge.tsx), so the two are never confused when they sit near each other.
 * Hover (or tap) explains what was verified.
 */
const SIZES = { sm: 'h-4 w-4', md: 'h-[18px] w-[18px]', lg: 'h-6 w-6' } as const;

export default function FounderVerified({ name, size = 'sm', className = '' }: { name?: string; size?: keyof typeof SIZES; className?: string }) {
  const [open, setOpen] = useState(false);
  const who = name || 'This founder';
  return (
    <span
      role="img"
      aria-label="Verified founder"
      className={`relative inline-flex shrink-0 cursor-help items-center align-middle font-jakarta ${className}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      // Cards are links: a tap on the tick explains it instead of opening the page.
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen((o) => !o); }}
    >
      {/* A shield, not the company's round seal: the two can sit on one line and still be told apart at a glance. */}
      <svg viewBox="0 0 24 24" className={`${SIZES[size]} text-[#12B76A]`} aria-hidden="true">
        <path fill="currentColor" d="M12 1.75c-.2 0-.4.04-.58.11L4.6 4.5A1.6 1.6 0 0 0 3.6 6v5.1c0 5.05 3.2 9.5 7.87 11.06.34.12.72.12 1.06 0 4.67-1.56 7.87-6 7.87-11.06V6a1.6 1.6 0 0 0-1-1.5l-6.82-2.64a1.6 1.6 0 0 0-.58-.11Z" />
        <path stroke="#fff" d="m8.3 12.1 2.6 2.6 4.8-5.3" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {/* Only mounted while open, so the explanation isn't part of the heading's or the card's text */}
      {open && (
        <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-dropdown mb-2 w-60 -translate-x-1/2 rounded-lg bg-gray-900 dark:bg-gray-800 px-3 py-2 text-left shadow-xl">
          <span className="block text-xs font-bold text-white">Verified founder</span>
          <span className="mt-0.5 block text-xs font-normal leading-relaxed text-gray-300">{who} confirmed an email address at their company.</span>
        </span>
      )}
    </span>
  );
}
