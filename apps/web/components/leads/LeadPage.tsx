import LeadForm from './LeadForm';
import type { LeadKind } from '@udyaibase/utils/leads';

/**
 * The page around a lead form: what it is for and what happens next on one side, the form on the other. Wide like
 * the rest of the site, on the site's own body colours, with the same red accent as the About page.
 */
const THEME = [
  '[--ld-surface:#FFFFFF] [--ld-inner:#F9FAFB] [--ld-border:#E5E7EB] [--ld-strong:#D1D5DB] [--ld-text:#111827] [--ld-muted:#4B5563] [--ld-faint:#6B7280] [--ld-accent:#B4121D] [--ld-button:#A80F14]',
  'dark:[--ld-surface:#111827] dark:[--ld-inner:#0B1120] dark:[--ld-border:#1F2937] dark:[--ld-strong:#374151] dark:[--ld-text:#FFFFFF] dark:[--ld-muted:#9CA3AF] dark:[--ld-faint:#9CA3AF] dark:[--ld-accent:#FF5A63] dark:[--ld-button:#E11D2A]',
].join(' ');

export default function LeadPage({ kind, kicker, title, accent, intro, steps, points }: {
  kind: LeadKind; kicker: string; title: string; accent: string; intro: string;
  steps: { title: string; desc: string }[]; points: string[];
}) {
  return (
    <div className={`${THEME} font-jakarta text-[color:var(--ld-text)]`}>
      <div className="mx-auto grid min-h-[calc(100dvh-7.5rem)] max-w-[1160px] grid-cols-1 gap-10 px-5 py-10 md:px-6 md:py-16 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16 lg:py-20">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-[13px] font-semibold tracking-[0.02em] text-[color:var(--ld-faint)]">{kicker}</p>
          <h1 className="mt-4 font-sora text-[34px] font-bold leading-[1.06] tracking-[-0.025em] md:text-[46px] lg:text-[52px]">
            {title} <span className="text-[color:var(--ld-accent)]">{accent}</span>
          </h1>
          <p className="mt-5 max-w-[46ch] text-base leading-[1.65] text-[color:var(--ld-muted)] md:text-lg">{intro}</p>

          <ol className="mt-8 border-t border-[color:var(--ld-border)]">
            {steps.map((s, i) => (
              <li key={s.title} className="flex gap-4 border-b border-[color:var(--ld-border)] py-4">
                <span className="w-7 shrink-0 font-sora text-2xl font-bold leading-none text-[color:var(--ld-accent)]">{i + 1}</span>
                <span className="flex flex-col gap-0.5">
                  <span className="text-[15px] font-bold">{s.title}</span>
                  <span className="text-sm leading-[1.55] text-[color:var(--ld-muted)]">{s.desc}</span>
                </span>
              </li>
            ))}
          </ol>

          <ul className="mt-6 flex flex-wrap gap-2">
            {points.map((p) => <li key={p} className="rounded-full border border-[color:var(--ld-border)] px-3.5 py-2 text-[13px] font-semibold">{p}</li>)}
          </ul>
        </div>

        <LeadForm kind={kind} />
      </div>
    </div>
  );
}
