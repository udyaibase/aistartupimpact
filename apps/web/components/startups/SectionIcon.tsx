import type { ReactNode } from 'react';

/**
 * The small icon tile in front of every section heading on a startup's page: one look everywhere (a dark rounded
 * square with a white icon, reversed in dark mode) so the headings read as a set. Pass the icon as the child.
 * Decorative only: the heading's words carry the meaning.
 */
export default function SectionIcon({ children, small = false }: { children: ReactNode; /** For the narrower sidebar headings. */ small?: boolean }) {
  return (
    <span aria-hidden
      className={`inline-flex shrink-0 items-center justify-center bg-gray-900 text-white dark:bg-white dark:text-gray-900 ${small ? 'h-6 w-6 rounded-md [&>svg]:h-3 [&>svg]:w-3' : 'h-7 w-7 rounded-lg [&>svg]:h-3.5 [&>svg]:w-3.5'}`}>
      {children}
    </span>
  );
}
