'use client';

/**
 * Frequently asked questions. The heading runs across the top; on a computer the questions fill the card in two
 * columns (so answers keep a comfortable line length and no half of the card is left empty), and on a phone they are
 * one list. Each question is its own row with a plus that turns into a cross, and the answer slides open under it.
 * The first one starts open so it is obvious the rows open. Works with the keyboard, and each button says whether
 * its answer is open.
 */

import { useState } from 'react';
import { CircleHelp, Plus } from 'lucide-react';
import SectionIcon from '@/components/startups/SectionIcon';

interface FAQSectionProps {
  faqs: Array<{
    question: string;
    answer: string;
  }>;
  title?: string;
  /** One short line under the heading. */
  subtitle?: string;
}

export default function FAQSection({ faqs, title = 'Frequently asked questions', subtitle = 'Quick answers to what people ask most.' }: FAQSectionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  if (!faqs || faqs.length === 0) return null;

  // One question row. `index` is its place in the whole list, so ids and the open state stay unique across columns.
  const row = (faq: { question: string; answer: string }, index: number) => {
    const open = openIndex === index;
    return (
      <div key={index}
        className={`rounded-md border transition-colors ${open ? 'border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/50' : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'}`}>
        <button
          type="button"
          onClick={() => setOpenIndex(open ? null : index)}
          className="flex w-full min-h-[44px] items-center justify-between gap-4 px-3.5 py-2.5 text-left"
          aria-expanded={open}
          aria-controls={`faq-answer-${index}`}
        >
          <span className="font-jakarta text-[13px] sm:text-sm font-semibold text-gray-900 dark:text-white">{faq.question}</span>
          <span aria-hidden
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-all duration-200 ${open ? 'rotate-45 border-gray-900 bg-gray-900 text-white dark:border-white dark:bg-white dark:text-gray-900' : 'border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`}>
            <Plus className="h-3.5 w-3.5" />
          </span>
        </button>
        {/* Rows of 0fr and 1fr let the answer slide open to its own height, whatever its length. */}
        <div id={`faq-answer-${index}`} aria-hidden={!open}
          className={`grid transition-[grid-template-rows] duration-200 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <div className="overflow-hidden">
            <p className="px-3.5 pb-3.5 pr-12 font-jakarta text-[13px] leading-relaxed text-gray-600 dark:text-gray-400">{faq.answer}</p>
          </div>
        </div>
      </div>
    );
  };

  // On a computer the questions run in two columns, filled top to bottom: the first half on the left, the rest on
  // the right. Each column is its own stack, so opening an answer never moves the other column.
  const half = Math.ceil(faqs.length / 2);
  const twoColumns = faqs.length >= 4;

  return (
    <div className="card !rounded-md p-4 sm:p-6">
      <div className="mb-4 flex flex-col gap-1.5">
        <h2 className="font-sora text-sm sm:text-base font-bold text-navy dark:text-white flex items-center gap-2.5">
          <SectionIcon><CircleHelp /></SectionIcon> {title}
        </h2>
        {subtitle && <p className="font-jakarta text-[13px] text-gray-600 dark:text-gray-400">{subtitle}</p>}
      </div>

      {twoColumns ? (
        <div className="grid gap-2 lg:grid-cols-2 lg:gap-x-4">
          <div className="space-y-2">{faqs.slice(0, half).map((f, i) => row(f, i))}</div>
          <div className="space-y-2">{faqs.slice(half).map((f, i) => row(f, half + i))}</div>
        </div>
      ) : (
        <div className="space-y-2">{faqs.map((f, i) => row(f, i))}</div>
      )}
    </div>
  );
}
