"use client";

import { Plus, Trash2 } from "lucide-react";
import { EXTRAS_LIMITS, type EventFaq } from "@/lib/events/page-extras";

/** Lines typed one under another become a list; blank lines are ignored. */
export const linesOf = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);

const label = "text-sm font-semibold text-gray-700 dark:text-gray-200 font-jakarta";
const hint = "text-xs text-gray-400 font-jakarta mt-1";

/**
 * Three optional parts of the public event page: "What you'll get", "Who should attend" and FAQs.
 * All are optional; a part left empty is simply not shown on the page.
 */
export default function EventPageExtras({ ic, highlights, setHighlights, audience, setAudience, faqs, setFaqs }: {
  /** The form's shared input style. */
  ic: string;
  highlights: string; setHighlights: (v: string) => void;
  audience: string; setAudience: (v: string) => void;
  faqs: EventFaq[]; setFaqs: (v: EventFaq[]) => void;
}) {
  const L = EXTRAS_LIMITS;
  const count = (text: string, max: number) => `${Math.min(linesOf(text).length, max)}/${max}`;
  const setFaq = (i: number, patch: Partial<EventFaq>) => setFaqs(faqs.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <>
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="event-highlights" className={label}>What attendees will get <span className="font-normal text-gray-400">(optional)</span></label>
          <span className="text-xs text-gray-400 font-jakarta">{count(highlights, L.highlights)}</span>
        </div>
        <textarea id="event-highlights" value={highlights} onChange={(e) => setHighlights(e.target.value)} rows={4}
          placeholder={"Founder talks and startup stories\nHands-on AI workshops\nInvestor and partner networking"} className={`${ic} resize-y`} />
        <p className={hint}>One per line, up to {L.highlights}. Keep each under {L.highlightChars} characters.</p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label htmlFor="event-audience" className={label}>Who should attend <span className="font-normal text-gray-400">(optional)</span></label>
          <span className="text-xs text-gray-400 font-jakarta">{count(audience, L.audience)}</span>
        </div>
        <textarea id="event-audience" value={audience} onChange={(e) => setAudience(e.target.value)} rows={3}
          placeholder={"Founders\nDevelopers\nStudents\nInvestors"} className={`${ic} resize-y`} />
        <p className={hint}>One per line, up to {L.audience}. A word or two each, like &quot;Founders&quot;.</p>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <span className={label}>FAQs <span className="font-normal text-gray-400">(optional)</span></span>
          {faqs.length < L.faqs && (
            <button type="button" onClick={() => setFaqs([...faqs, { q: "", a: "" }])} className="inline-flex items-center gap-1 min-h-[40px] px-1 text-sm text-brand font-semibold font-jakarta hover:underline">
              <Plus className="w-3.5 h-3.5" /> Add question
            </button>
          )}
        </div>
        {faqs.length === 0 && <p className="text-xs text-gray-400 font-jakarta">Answer the questions people ask most, like what to bring or whether food is included.</p>}
        <div className="space-y-3">
          {faqs.map((f, i) => (
            <div key={i} className="rounded-xl border border-gray-200 dark:border-gray-700 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <input aria-label={`Question ${i + 1}`} value={f.q} onChange={(e) => setFaq(i, { q: e.target.value.slice(0, L.questionChars) })} placeholder="Question, e.g. What should I bring?" className={ic} />
                <button type="button" onClick={() => setFaqs(faqs.filter((_, j) => j !== i))} aria-label={`Remove question ${i + 1}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40">
                  <Trash2 className="w-4 h-4" aria-hidden />
                </button>
              </div>
              <textarea aria-label={`Answer ${i + 1}`} value={f.a} onChange={(e) => setFaq(i, { a: e.target.value.slice(0, L.answerChars) })} rows={2} placeholder="Answer" className={`${ic} resize-y`} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
