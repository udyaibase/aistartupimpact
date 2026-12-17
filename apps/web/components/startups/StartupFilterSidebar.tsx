'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { DirectoryFacets, FacetKey } from '@/lib/startups/directory';

export type SidebarGroup = {
  key: FacetKey;
  label: string;
  /** The current value ('' = any). */
  value: string;
  /** Options that always exist (stages, team sizes…). Values met only in the counts (sectors, cities) are added. */
  options?: { value: string; label: string }[];
  labelFor?: (value: string) => string;
  /** Options shown before "Show all". */
  initial?: number;
  /** Starts folded. */
  folded?: boolean;
};

/**
 * The filters of the full startup list as a column beside the results (desktop and tablet). Every option shows how
 * many startups it would give with the other filters applied; options that would give none are left out unless picked.
 * One value per filter, like the rest of the list: picking the chosen option again clears it.
 */
export default function StartupFilterSidebar({
  groups, facets, onChange, onClearAll, activeCount, top,
}: {
  groups: SidebarGroup[];
  facets: DirectoryFacets | null;
  onChange: (key: FacetKey, value: string) => void;
  onClearAll: () => void;
  activeCount: number;
  /** Distance from the top of the window while it sticks. */
  top: number;
}) {
  return (
    <aside
      aria-label="Filter startups"
      style={{ top, maxHeight: `calc(100vh - ${top + 16}px)` }}
      className="sticky self-start overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 pt-4 pb-2 scrollbar-thin"
    >
      <div className="flex items-center justify-between pb-3">
        <h2 className="font-sora text-sm font-bold text-navy dark:text-white">Filters</h2>
        {activeCount > 0 && (
          <button type="button" onClick={onClearAll} className="text-xs font-semibold text-brand font-jakarta hover:underline">
            Clear all ({activeCount})
          </button>
        )}
      </div>
      <div className="divide-y divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
        {groups.map((g) => (
          <FilterGroup key={g.key} group={g} counts={facets?.[g.key] ?? null} onChange={(v) => onChange(g.key, v)} />
        ))}
      </div>
    </aside>
  );
}

function FilterGroup({ group, counts, onChange }: { group: SidebarGroup; counts: { value: string; count: number }[] | null; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(!group.folded || !!group.value);
  const [showAll, setShowAll] = useState(false);
  const countOf = new Map((counts ?? []).map((c) => [c.value.toLowerCase(), c.count]));
  const label = (v: string) => group.options?.find((o) => o.value === v)?.label ?? group.labelFor?.(v) ?? v;

  // Fixed options in their own order; the rest (sectors, cities) biggest first, as the counts come.
  const values = group.options
    ? [...group.options.map((o) => o.value), ...(counts ?? []).map((c) => c.value).filter((v) => !group.options!.some((o) => o.value.toLowerCase() === v.toLowerCase()))]
    : (counts ?? []).map((c) => c.value);
  const shown = values.filter((v) => v && (counts === null || (countOf.get(v.toLowerCase()) ?? 0) > 0 || v === group.value));
  if (group.value && !shown.some((v) => v.toLowerCase() === group.value.toLowerCase())) shown.unshift(group.value);

  const initial = group.initial ?? 6;
  const visible = showAll ? shown : shown.slice(0, initial);
  // Keep the picked option in view even when it sits below the fold.
  if (!showAll && group.value && !visible.some((v) => v.toLowerCase() === group.value.toLowerCase())) visible.push(group.value);
  const id = `filter-${group.key}`;

  if (shown.length === 0) return null;

  return (
    <section className="py-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={id}
        className="flex w-full items-center justify-between gap-2 py-1 text-left"
      >
        <h3 className="text-[13px] font-semibold text-navy dark:text-white font-jakarta">
          {group.label}
          {group.value && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-brand align-middle" aria-label="(filter on)" />}
        </h3>
        <ChevronDown className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div id={id} role="radiogroup" aria-label={group.label} className="mt-1.5 space-y-0.5">
          {visible.map((v) => {
            const on = v.toLowerCase() === group.value.toLowerCase();
            const n = countOf.get(v.toLowerCase());
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(on ? '' : v)}
                className={`group flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors ${on ? 'bg-brand/5' : 'hover:bg-gray-100 dark:hover:bg-gray-800/70'}`}
              >
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? 'border-brand' : 'border-gray-300 dark:border-gray-600 group-hover:border-gray-400'}`} aria-hidden>
                  {on && <span className="h-2 w-2 rounded-full bg-brand" />}
                </span>
                <span className={`min-w-0 flex-1 truncate text-[13px] font-jakarta ${on ? 'font-semibold text-brand' : 'text-gray-700 dark:text-gray-300'}`}>{label(v)}</span>
                {n != null && <span className="shrink-0 text-xs tabular-nums text-gray-400">{n.toLocaleString('en-IN')}</span>}
              </button>
            );
          })}
          {shown.length > initial && (
            <button type="button" onClick={() => setShowAll((s) => !s)} className="px-2 pt-1 text-xs font-semibold text-brand font-jakarta hover:underline">
              {showAll ? 'Show fewer' : `Show all ${shown.length}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
