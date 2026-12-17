'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from 'lucide-react';
import TurnstileWidget from '@/components/shared/TurnstileWidget';

/**
 * The newsletter page, built from the "Newsletter v2" design (desktop and mobile): one rounded panel that fills the
 * screen, the offer centred on top and "Inside every issue" in a band below. The layout, sizes and red accent are
 * the design's; the body colours and the type are the site's own (Sora for headings and numerals, Plus Jakarta
 * Sans for text), so the page is consistent with the rest of the site.
 */

// The design's layout with the site's own body colours, so the page sits on the same background as every other
// page: white panels, the usual grey borders and text. Only the red accent comes from the design.
const THEME = [
  '[--nl-bg:#FFFFFF] [--nl-band:#F9FAFB] [--nl-surface:#FFFFFF] [--nl-border:#E5E7EB] [--nl-text:#111827] [--nl-muted:#4B5563] [--nl-faint:#6B7280]',
  '[--nl-accent:#B4121D] [--nl-button:#A80F14] [--nl-tint:#FBEBEC] [--nl-shadow:0_12px_32px_rgba(17,24,39,0.08)]',
  'dark:[--nl-bg:#111827] dark:[--nl-band:#0D1320] dark:[--nl-surface:#1F2937] dark:[--nl-border:#374151] dark:[--nl-text:#FFFFFF] dark:[--nl-muted:#9CA3AF] dark:[--nl-faint:#9CA3AF]',
  'dark:[--nl-accent:#FF5A63] dark:[--nl-button:#E11D2A] dark:[--nl-tint:#2A1419] dark:[--nl-shadow:0_18px_40px_rgba(0,0,0,0.5)]',
].join(' ');

const NUMERAL = 'font-sora font-bold leading-none text-[color:var(--nl-accent)]';
const validEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

interface Highlight { id: number; title: string; link: string | null }

export default function NewsletterClient({ rounds, story }: {
  rounds: { name: string; amount: string }[];
  /** The newest founder story on the site, shown under item 02. */
  story: { title: string; href: string; by: string | null } | null;
}) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // An address that unsubscribed before must confirm by email first.
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const token = useRef('');
  // A check works once: bump this after each attempt so the widget starts a fresh one.
  const [checkRound, setCheckRound] = useState(0);
  // "Read a past issue" shows only when there is a real one to open.
  const [pastIssue, setPastIssue] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/newsletter-highlights?t=${Date.now()}`, { cache: 'no-store' }).then((r) => r.json())
      .then((d) => { const first = (d.highlights as Highlight[] | undefined)?.find((h) => h.link && h.link !== '#'); if (d.success && first?.link) setPastIssue(first.link); })
      .catch(() => {});
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!validEmail(email)) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    try {
      const res = await fetch('/api/newsletter/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.trim(), source: 'newsletter_page', turnstileToken: token.current }) });
      const data = await res.json().catch(() => ({}));
      if (data.success || res.ok) {
        if (!data.pending) { try { localStorage.setItem('newsletter_subscribed', 'true'); } catch { /* storage is off */ } }
        setPending(!!data.pending);
        setDone(true);
        setEmail('');
      } else {
        setError(data.error || 'Couldn’t subscribe. Please try again.');
      }
    } catch {
      setError('Couldn’t subscribe. Check your connection and try again.');
    } finally {
      token.current = ''; setCheckRound((r) => r + 1);
      setBusy(false);
    }
  };

  const items = [
    { n: '01', title: 'The week’s funding rounds', desc: 'Who raised, how much and who backed them.' },
    { n: '02', title: 'Founder stories and interviews', desc: 'How Indian AI founders are building, in their own words.' },
    { n: '03', title: 'Tools worth your time', desc: 'Curated new AI tools, with honest reviews.' },
  ];

  return (
    // One screen: the height of the window less the site header. On phones the panel runs edge to edge.
    <section className={`${THEME} flex min-h-[calc(100dvh-7.5rem)] bg-[var(--nl-bg)] font-jakarta text-[color:var(--nl-text)] md:items-center md:bg-transparent md:px-6 md:py-6`}>
      <div className="mx-auto flex w-full max-w-[1120px] flex-col overflow-hidden bg-[var(--nl-bg)] md:rounded-[32px] md:border md:border-[color:var(--nl-border)]">

        {/* The offer */}
        <div className="flex flex-col items-center gap-5 px-5 pb-8 pt-10 text-center md:gap-[18px] md:px-12 md:pb-9 md:pt-11">
          <p className="flex items-center gap-2 rounded-full border border-[color:var(--nl-border)] bg-[var(--nl-surface)] py-[5px] pl-[5px] pr-3 text-xs font-semibold text-[color:var(--nl-muted)] md:gap-2.5 md:py-1.5 md:pl-1.5 md:pr-3.5 md:text-[13px]">
            <span className="rounded-full bg-[#E11D2A] px-[7px] py-[3px] text-[10px] font-extrabold tracking-[0.06em] text-white md:px-[9px] md:text-[11px]">WEEKLY</span>
            <span className="md:hidden">Fridays, 9 AM IST · Free</span>
            <span className="hidden md:inline">Every Friday at 9 AM IST · Free</span>
          </p>

          <h1 className="max-w-[760px] font-sora text-[36px] font-bold leading-[1.05] tracking-[-0.02em] md:text-[46px] lg:text-[54px]">
            Don’t miss the AI <span className="text-[color:var(--nl-accent)]">signal</span> <br className="hidden md:block" />in the noise.
          </h1>

          <p className="max-w-[540px] text-base leading-[1.6] text-[color:var(--nl-muted)] md:text-lg">
            Funding rounds, founder stories and new tools from India’s AI ecosystem. One email a week.
          </p>

          {done ? (
            <div role="status" className="flex w-full max-w-[520px] items-center justify-center gap-3 rounded-full border border-[color:var(--nl-border)] bg-[var(--nl-surface)] px-6 py-3 shadow-[var(--nl-shadow)]">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-green-600" aria-hidden />
              <p className="text-[15px] font-semibold">{pending ? 'Almost done. We sent you an email: click the link in it to confirm.' : 'You’re subscribed. Your first email arrives this Friday.'}</p>
            </div>
          ) : (
            <form onSubmit={submit} noValidate className="flex w-full max-w-[520px] flex-col items-center gap-2.5 pt-1.5 md:gap-3">
              {/* Phones: the box, then the button under it. Wider: one pill holding both. */}
              <div className="flex w-full flex-col gap-2.5 md:flex-row md:gap-1 md:rounded-full md:border md:border-[color:var(--nl-border)] md:bg-[var(--nl-surface)] md:p-1 md:shadow-[var(--nl-shadow)] md:focus-within:border-[color:var(--nl-muted)]">
                <label className="flex h-12 min-w-0 shrink-0 items-center rounded-full md:flex-1 md:shrink border border-[color:var(--nl-border)] bg-[var(--nl-surface)] px-5 focus-within:border-[color:var(--nl-muted)] md:h-auto md:border-0 md:bg-transparent md:pl-5 md:pr-0">
                  <span className="sr-only">Email address</span>
                  <input type="email" inputMode="email" autoComplete="email" required value={email} id="newsletter-email"
                    onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="Your work email"
                    aria-invalid={!!error} aria-describedby={error ? 'newsletter-error' : undefined}
                    className="h-10 min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] md:text-base text-[color:var(--nl-text)] placeholder:text-[color:var(--nl-faint)] focus:outline-none focus:ring-0" />
                </label>
                <button type="submit" disabled={busy} className="flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[var(--nl-button)] px-6 text-[15px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 md:h-11">
                  {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Subscribing…</> : <><span className="md:hidden">Subscribe free</span><span className="hidden md:inline">Subscribe</span> <ArrowRight className="h-4 w-4" strokeWidth={2.4} aria-hidden /></>}
                </button>
              </div>
              <div className="flex justify-center empty:hidden">
                <TurnstileWidget key={checkRound} onSuccess={(t) => { token.current = t; }} onExpire={() => { token.current = ''; }} />
              </div>
              {error && <p id="newsletter-error" role="alert" className="text-sm font-semibold text-[color:var(--nl-accent)]">{error}</p>}
            </form>
          )}

          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] text-[color:var(--nl-faint)]">
            <span><strong className="font-extrabold text-[color:var(--nl-text)]">5,000+</strong> <span className="md:hidden">readers</span><span className="hidden md:inline">founders, investors &amp; engineers</span></span>
            <span aria-hidden className="h-[3px] w-[3px] rounded-full bg-[var(--nl-faint)]" />
            <span><span className="md:hidden">No spam · Unsubscribe anytime</span><span className="hidden md:inline">No spam · One-click unsubscribe</span></span>
          </p>
        </div>

        {/* Inside every issue */}
        <div className="flex-1 border-t border-[color:var(--nl-border)] bg-[var(--nl-band)]">
          <div className="flex items-center justify-between gap-4 px-5 pb-1.5 pt-[22px] md:border-b md:border-[color:var(--nl-border)] md:px-10 md:py-4">
            <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-[color:var(--nl-faint)] md:text-xs">Inside every issue</h2>
            {pastIssue && (
              <a href={pastIssue} className="text-[13px] font-bold text-[color:var(--nl-accent)] hover:underline md:text-sm">
                <span className="md:hidden">Past issues →</span><span className="hidden md:inline">Read a past issue →</span>
              </a>
            )}
          </div>

          <ul className="px-5 pb-6 md:grid md:grid-cols-3 md:p-0">
            {items.map((item, i) => (
              <li key={item.n} className={`flex items-start gap-3.5 border-[color:var(--nl-border)] py-4 md:flex-col md:gap-3.5 md:py-0 md:pb-6 md:pt-5 ${i < 2 ? 'border-b md:border-b-0 md:border-r' : ''} ${i === 0 ? 'md:pl-10 md:pr-8' : i === 1 ? 'md:px-8' : 'md:pl-8 md:pr-10'}`}>
                <span className={`${NUMERAL} w-[30px] shrink-0 text-2xl md:w-auto md:text-[30px]`}>{item.n}</span>
                <div className="flex flex-col gap-[3px] md:gap-1.5">
                  <p className="text-[15px] font-bold md:text-[17px]">{item.title}</p>
                  <p className="text-[13px] leading-[1.45] text-[color:var(--nl-muted)] md:text-sm md:leading-[1.55]">{item.desc}</p>
                </div>

                {/* The small example under each item, on wider screens only (as in the design). */}
                {i === 0 && rounds.length > 0 && (
                  <ul className="hidden w-full flex-col rounded-[14px] border border-[color:var(--nl-border)] bg-[var(--nl-surface)] text-[13px] md:flex">
                    {rounds.map((r, n) => (
                      <li key={r.name} className={`flex justify-between gap-2 px-3 py-2.5 ${n < rounds.length - 1 ? 'border-b border-[color:var(--nl-border)]' : ''}`}>
                        <span className="truncate font-bold">{r.name}</span>
                        <span className="shrink-0 font-extrabold text-[color:var(--nl-accent)]">{r.amount}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {i === 1 && (
                  <div className="hidden w-full items-start gap-2.5 rounded-[14px] border border-[color:var(--nl-border)] bg-[var(--nl-surface)] px-3.5 py-3 md:flex">
                    <span aria-hidden className={`${NUMERAL} text-[34px] leading-[0.9]`}>“</span>
                    {story ? (
                      <a href={story.href} className="group min-w-0">
                        <span className="line-clamp-2 text-sm font-bold leading-[1.35] text-[color:var(--nl-text)] group-hover:text-[color:var(--nl-accent)]">{story.title}</span>
                        <span className="mt-1 block text-xs text-[color:var(--nl-faint)]">{story.by ? `${story.by} · ` : ''}Read the story →</span>
                      </a>
                    ) : (
                      <p className="text-[15px] italic leading-[1.4] text-[color:var(--nl-muted)]">The story behind the startup, in the founder’s own words.</p>
                    )}
                  </div>
                )}
                {i === 2 && (
                  <ul className="hidden flex-wrap gap-2 md:flex">
                    {['New launches', 'Reviews'].map((t) => <li key={t} className="rounded-full border border-[color:var(--nl-border)] bg-[var(--nl-surface)] px-[11px] py-[7px] text-xs font-bold">{t}</li>)}
                    <li className="rounded-full border border-[color:var(--nl-tint)] bg-[var(--nl-tint)] px-[11px] py-[7px] text-xs font-bold text-[color:var(--nl-accent)]">Recommendations</li>
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
