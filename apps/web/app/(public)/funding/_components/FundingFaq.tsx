import type { Faq } from '@/lib/funding/insights';

/** Visible FAQ. Its text is the same as the FAQPage structured data, as Google requires. */
export default function FundingFaq({ id, title, faq }: { id: string; title: string; faq: Faq[] }) {
  if (!faq.length) return null;
  return (
    <section aria-labelledby={id} className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6">
      <h2 id={id} className="font-sora font-extrabold text-[17px] sm:text-lg leading-tight tracking-[-0.01em] text-navy dark:text-white mb-2">{title}</h2>
      <div className="divide-y divide-gray-100 dark:divide-gray-800">
        {faq.map((f) => (
          <details key={f.q} className="group py-3">
            <summary className="cursor-pointer list-none flex items-start justify-between gap-4 font-sora font-semibold text-sm sm:text-base text-navy dark:text-white">
              <h3 className="font-sora font-semibold text-sm sm:text-base">{f.q}</h3>
              <span aria-hidden className="text-brand transition-transform group-open:rotate-45 text-lg leading-none">+</span>
            </summary>
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400 font-jakarta leading-relaxed">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
