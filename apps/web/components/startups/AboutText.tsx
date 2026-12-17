'use client';

import { useState } from 'react';

/**
 * A startup's description in its About section. Long ones show the first few lines with "Read more", so the whole
 * text is reachable instead of being cut off for good. The full text is always in the page for search engines.
 */
const LONG = 320;

export default function AboutText({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG;
  return (
    <div>
      <p className={`whitespace-pre-line font-jakarta text-[13px] leading-relaxed text-gray-700 dark:text-gray-300 ${long && !open ? 'line-clamp-4' : ''}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
          className="mt-1.5 text-[13px] font-semibold font-jakarta text-gray-900 dark:text-white hover:underline">
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}
