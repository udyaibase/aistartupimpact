/**
 * The default pictures shown where a photo or a logo was never uploaded.
 *
 * Each one is a small two-tone drawing that takes the place of the old single letter. It is sized in "em",
 * so it grows and shrinks with the text size of the box it sits in, exactly as the letter did, and it takes
 * the box's text colour, so it fits light mode, dark mode and the brand colour without extra rules.
 * They are decoration only: the name is always written next to them, so screen readers skip them.
 */
const box = 'inline-block h-[1.5em] w-[1.5em] shrink-0 align-middle';

/** A person: for a founder, author, speaker or member with no photo. */
export function PersonMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false" className={`${box} ${className}`}>
      <circle cx="12" cy="8.5" r="4" />
      <path opacity=".45" d="M4 20.2c0-3.9 3.6-6.7 8-6.7s8 2.8 8 6.7c0 .7-.6 1.3-1.3 1.3H5.300c-.7 0-1.300-.600-1.300-1.300z" />
    </svg>
  );
}

/** A building: for a startup or company with no logo. */
export function CompanyMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false" className={`${box} ${className}`}>
      <path opacity=".45" d="M13.500 9.500h5.500c.800 0 1.500.700 1.500 1.500v10h-7z" />
      <path fillRule="evenodd" d="M5 3h7.500c.800 0 1.500.700 1.500 1.500V21H3.500V4.500C3.500 3.700 4.200 3 5 3zm1.500 3.500v2h2v-2zm3.500 0v2h2v-2zm-3.500 4v2h2v-2zm3.500 0v2h2v-2zm-2.250 4.500V21h2.500v-6z" />
    </svg>
  );
}

/** A spark over a tile: for an AI tool or product with no logo. */
export function ToolMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false" className={`${box} ${className}`}>
      <rect opacity=".45" x="3" y="3" width="18" height="18" rx="5" />
      <path d="M12 6.500l1.400 3.300a1.500 1.500 0 0 0 .800.800l3.300 1.400-3.300 1.400a1.500 1.500 0 0 0-.800.800L12 17.500l-1.400-3.300a1.500 1.500 0 0 0-.800-.800L6.500 12l3.300-1.400a1.500 1.500 0 0 0 .800-.800z" />
    </svg>
  );
}
