'use client';

import { useState } from 'react';
import { Check, LayoutList, Minus, Scale } from 'lucide-react';
import SectionIcon from '@/components/startups/SectionIcon';

/**
 * A tool's key features and use cases in one card (pill tabs when it has both), and its strengths and limitations in
 * a second card, side by side so both are in view at once. Plain rows with a small mark, no coloured boxes, so they
 * read as part of the page. Limitations get a neutral dash, not a warning colour: they are information, not an alarm.
 * The two cards carry the ids the page's jump links point at (#features and #pros-cons).
 */
interface Item { id: string; text: string }

interface ToolDetailTabsProps {
  features: Item[];
  useCases: Item[];
  pros: Item[];
  cons: Item[];
}

type TabId = 'features' | 'usecases';

const row = 'flex items-start gap-2.5 border-t border-gray-100 dark:border-gray-800 py-2.5 first:border-t-0';
const rowText = 'font-jakarta text-[13px] sm:text-sm leading-relaxed text-gray-700 dark:text-gray-300';
const clean = (text: string) => text.replace(/^[•\-\*]\s*/, '');
const Tick = () => (
  <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400"><Check className="h-3 w-3" /></span>
);
const Dash = () => (
  <span aria-hidden className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"><Minus className="h-3 w-3" /></span>
);

export default function ToolDetailTabs({ features, useCases, pros, cons }: ToolDetailTabsProps) {
  const tabs: { id: TabId; label: string; short: string; items: Item[] }[] = [
    { id: 'features' as const, label: 'Key features', short: 'Features', items: features },
    { id: 'usecases' as const, label: 'Use cases', short: 'Use cases', items: useCases },
  ].filter((t) => t.items.length > 0);

  const [activeTab, setActiveTab] = useState<TabId>(tabs[0]?.id ?? 'features');

  const hasProsCons = pros.length > 0 || cons.length > 0;
  if (tabs.length === 0 && !hasProsCons) return null;
  const active = tabs.find((t) => t.id === activeTab) ?? tabs[0];
  const title = tabs.length === 1 ? tabs[0].label : 'Features and use cases';

  return (
    <div className="space-y-4 sm:space-y-6">
      {tabs.length > 0 && (
        <div id="features" className="card !rounded-md p-4 sm:p-6 scroll-mt-28">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="font-sora text-base sm:text-lg font-bold text-navy dark:text-white flex items-center gap-2.5">
              <SectionIcon><LayoutList /></SectionIcon> {title}
            </h2>

            {tabs.length > 1 && (
              <div role="tablist" aria-label={title} className="-mx-1 flex gap-1.5 overflow-x-auto px-1 scrollbar-hide">
                {tabs.map((tab) => {
                  const on = tab.id === active.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={on}
                      aria-controls={`tool-tab-${tab.id}`}
                      id={`tool-tab-button-${tab.id}`}
                      onClick={() => setActiveTab(tab.id)}
                      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 font-jakarta text-[13px] font-semibold transition-colors ${
                        on
                          ? 'border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900'
                          : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-gray-400 dark:hover:border-gray-500'
                      }`}
                    >
                      {tab.label}
                      <span className={`tabular-nums text-[11px] font-medium ${on ? 'text-white/70 dark:text-gray-900/60' : 'text-gray-500 dark:text-gray-400'}`}>{tab.items.length}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <ul role="tabpanel" id={`tool-tab-${active.id}`} aria-labelledby={tabs.length > 1 ? `tool-tab-button-${active.id}` : undefined}
            className="mt-4 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            {active.items.map((item) => (
              <li key={item.id} className={`${row} sm:[&:nth-child(2)]:border-t-0`}>
                <Tick />
                <span className={rowText}>{clean(item.text)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Strengths and limitations side by side, both in view, so the limitations aren't hidden behind a tab */}
      {hasProsCons && (
        <div id="pros-cons" className="card !rounded-md p-4 sm:p-6 scroll-mt-28">
          <h2 className="font-sora text-base sm:text-lg font-bold text-navy dark:text-white flex items-center gap-2.5">
            <SectionIcon><Scale /></SectionIcon> {pros.length && cons.length ? 'Strengths and limitations' : pros.length ? 'Strengths' : 'Limitations'}
          </h2>
          <div className={`mt-4 grid grid-cols-1 gap-x-8 gap-y-5 ${pros.length && cons.length ? 'sm:grid-cols-2' : ''}`}>
            {pros.length > 0 && (
              <div>
                {cons.length > 0 && <h3 className="mb-1 font-jakarta text-xs font-semibold text-emerald-700 dark:text-emerald-400">Strengths</h3>}
                <ul>
                  {pros.map((item) => <li key={item.id} className={row}><Tick /><span className={rowText}>{clean(item.text)}</span></li>)}
                </ul>
              </div>
            )}
            {cons.length > 0 && (
              <div>
                {pros.length > 0 && <h3 className="mb-1 font-jakarta text-xs font-semibold text-gray-600 dark:text-gray-400">Limitations</h3>}
                <ul>
                  {cons.map((item) => <li key={item.id} className={row}><Dash /><span className={rowText}>{clean(item.text)}</span></li>)}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
