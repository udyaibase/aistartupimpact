'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Lightbulb, Loader2, MessageSquareText, Star, ThumbsUp, TriangleAlert, Wrench } from 'lucide-react';
import {
  FEEDBACK_KINDS, FEEDBACK_KIND_HELP, FEEDBACK_KIND_LABEL, FEEDBACK_MESSAGE_MAX, FEEDBACK_MESSAGE_MIN,
  FEEDBACK_STATUS_FOR_SENDER, type FeedbackKind, type FeedbackStatus,
} from '@udyaibase/utils/portal-feedback';

interface Item {
  id: string; reference: string; kind: FeedbackKind; message: string; rating: number | null;
  status: FeedbackStatus; reply: string | null; repliedAt: string | null; createdAt: string;
}

const KIND_ICON: Record<FeedbackKind, typeof Lightbulb> = { FEATURE: Lightbulb, IMPROVEMENT: Wrench, PROBLEM: TriangleAlert, PRAISE: ThumbsUp };
const PLACEHOLDER: Record<FeedbackKind, string> = {
  FEATURE: 'What would you like to be able to do, and what would it help you with?',
  IMPROVEMENT: 'Which part, and what makes it slow or confusing?',
  PROBLEM: 'What did you do, what did you expect, and what happened instead?',
  PRAISE: 'What works well for you?',
};
const STATUS_STYLE: Record<FeedbackStatus, string> = {
  NEW: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300',
  REVIEWING: 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-400',
  PLANNED: 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400',
  DONE: 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400',
  NOT_PLANNED: 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400',
};
const RATING_WORD = ['', 'Very poor', 'Poor', 'Okay', 'Good', 'Very good'];
const dateText = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

/**
 * Feedback and feature requests for one portal: a short form, and below it everything this account has sent,
 * with where each one stands and any reply from the team. Urgent problems belong in Support, which promises a
 * reply; this page says so.
 */
export default function PortalFeedback({ apiPath, portalName, supportHref }: {
  /** The portal's own feedback API, e.g. /api/founder/feedback. */
  apiPath: string;
  /** As written to the reader, e.g. "founder portal". */
  portalName: string;
  supportHref: string;
}) {
  const [kind, setKind] = useState<FeedbackKind>('FEATURE');
  const [message, setMessage] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [canContact, setCanContact] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [listError, setListError] = useState('');
  const fromPath = useRef<string | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const sentRef = useRef<HTMLDivElement>(null);

  // The portal page the person came from, so the team knows what the feedback is about.
  useEffect(() => {
    try {
      const ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === window.location.origin) fromPath.current = ref.pathname;
    } catch { /* no usable referrer */ }
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(apiPath, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'failed');
      setItems(data.items); setListError('');
    } catch {
      setListError("Couldn't load what you've sent before. Refresh the page to try again.");
      setItems((prev) => prev ?? []);
    }
  }, [apiPath]);
  useEffect(() => { void load(); }, [load]);

  const tooShort = message.trim().length < FEEDBACK_MESSAGE_MIN;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    if (tooShort) {
      setError(`Tell us a little more (at least ${FEEDBACK_MESSAGE_MIN} characters).`);
      requestAnimationFrame(() => errorRef.current?.focus());
      return;
    }
    setSending(true); setError(''); setSent(null);
    try {
      const res = await fetch(apiPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, message, rating, canContact, fromPath: fromPath.current }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || "Couldn't send that. Try again.");
      setSent(data.reference); setMessage(''); setRating(null);
      requestAnimationFrame(() => sentRef.current?.focus());
      void load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send that. Try again.");
      requestAnimationFrame(() => errorRef.current?.focus());
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-bold text-gray-900 dark:text-white">Feedback</h1>
        <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">
          Tell us what would make the {portalName} better. We read everything, and you can follow each one below.
          Need help right now? <Link href={supportHref} className="font-semibold text-brand hover:underline">Contact support</Link>, where we promise a reply.
        </p>
      </div>

      <form onSubmit={submit} noValidate className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 space-y-5">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">What is it about?</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FEEDBACK_KINDS.map((k) => {
              const Icon = KIND_ICON[k];
              const on = kind === k;
              return (
                <label key={k} className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-brand ${
                  on ? 'border-brand bg-brand/5 text-brand' : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600'}`}>
                  <input type="radio" name="feedback-kind" value={k} checked={on} onChange={() => setKind(k)} className="sr-only" />
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span>{FEEDBACK_KIND_LABEL[k]}</span>
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400">{FEEDBACK_KIND_HELP[kind]}</p>
        </fieldset>

        <div>
          <label htmlFor="feedback-message" className="mb-1.5 block text-sm font-semibold text-gray-900 dark:text-white">Your feedback</label>
          <textarea
            id="feedback-message"
            value={message}
            onChange={(e) => { setMessage(e.target.value); if (error) setError(''); }}
            rows={5}
            maxLength={FEEDBACK_MESSAGE_MAX}
            placeholder={PLACEHOLDER[kind]}
            aria-describedby="feedback-count"
            aria-invalid={!!error}
            className="w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-950 px-3 py-2.5 text-[15px] leading-relaxed text-gray-900 dark:text-white placeholder:text-gray-400 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand"
          />
          <p id="feedback-count" className="mt-1 text-right text-xs tabular-nums text-gray-400">{message.length.toLocaleString('en-IN')} / {FEEDBACK_MESSAGE_MAX.toLocaleString('en-IN')}</p>
        </div>

        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold text-gray-900 dark:text-white">
            How is the {portalName} overall? <span className="font-normal text-gray-500 dark:text-gray-400">Optional</span>
          </legend>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={rating === n}
                aria-label={`${n} out of 5: ${RATING_WORD[n]}`}
                onClick={() => setRating(rating === n ? null : n)}
                className="flex h-11 w-11 items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <Star className={`h-6 w-6 ${rating !== null && n <= rating ? 'fill-yellow-400 text-yellow-400' : 'text-gray-300 dark:text-gray-600'}`} aria-hidden />
              </button>
            ))}
            <span className="ml-2 text-sm text-gray-600 dark:text-gray-400" aria-live="polite">{rating ? RATING_WORD[rating] : ''}</span>
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-start gap-2.5 text-sm text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={canContact} onChange={(e) => setCanContact(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[var(--brand-color,#FF3131)]" />
          <span>You can email me about this if you need more detail.</span>
        </label>

        {error && (
          <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20 px-3 py-2 text-sm text-red-700 dark:text-red-400 focus:outline-none">
            {error}
          </p>
        )}
        {sent && (
          <div ref={sentRef} tabIndex={-1} role="status" className="flex items-start gap-2 rounded-lg border border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/20 px-3 py-2.5 text-sm text-green-800 dark:text-green-300 focus:outline-none">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>Thank you. Your feedback is saved as <strong className="font-semibold">{sent}</strong>; you can follow it below.</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={sending} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand px-5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60">
            {sending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {sending ? 'Sending' : 'Send feedback'}
          </button>
          <p className="text-xs text-gray-500 dark:text-gray-400">Sent with your name and email. Please leave out passwords and other people&apos;s personal details.</p>
        </div>
      </form>

      <section aria-labelledby="feedback-mine">
        <h2 id="feedback-mine" className="mb-2 text-base font-bold text-gray-900 dark:text-white">What you&apos;ve sent</h2>
        {listError && <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">{listError}</p>}
        {items === null ? (
          <div className="flex items-center justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-gray-400" aria-label="Loading" /></div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 dark:border-gray-700 px-4 py-10 text-center">
            <MessageSquareText className="mx-auto mb-2 h-8 w-8 text-gray-300 dark:text-gray-600" aria-hidden />
            <p className="text-sm font-semibold text-gray-900 dark:text-white">Nothing sent yet</p>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Your ideas and feedback will appear here, with where each one stands.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((it) => (
              <li key={it.id} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-500 dark:text-gray-400">
                  <span className="font-semibold text-gray-700 dark:text-gray-300">{FEEDBACK_KIND_LABEL[it.kind]}</span>
                  <span aria-hidden>·</span>
                  <span>{dateText(it.createdAt)}</span>
                  <span aria-hidden>·</span>
                  <span className="tabular-nums">{it.reference}</span>
                  <span className={`ml-auto rounded px-2 py-0.5 font-semibold ${STATUS_STYLE[it.status]}`}>{FEEDBACK_STATUS_FOR_SENDER[it.status]}</span>
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800 dark:text-gray-200">{it.message}</p>
                {it.reply && (
                  <div className="mt-3 border-l-2 border-brand pl-3">
                    <p className="text-xs font-semibold text-gray-500 dark:text-gray-400">Reply from Udyaibase{it.repliedAt ? `, ${dateText(it.repliedAt)}` : ''}</p>
                    <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800 dark:text-gray-200">{it.reply}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
