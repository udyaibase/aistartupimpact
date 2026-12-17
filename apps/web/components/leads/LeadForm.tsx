'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';
import TurnstileWidget from '@/components/shared/TurnstileWidget';
import { ADVERTISE_OPEN } from '@/lib/advertise-open';
import {
  BUDGET_RANGES, LEAD_LIMITS, PARTNER_TYPES, STORY_CHANNELS, STORY_STAGES, TIMELINES, cleanLead, type LeadKind,
} from '@udyaibase/utils/leads';

/**
 * The "Partner with us" and "Feature your story" forms: one component, two sets of questions. The same checks run
 * here (to show a problem at its field) and on the server (where they count). What is sent becomes a lead that
 * only the team can read, in the admin.
 */

const FIELD = 'w-full min-h-[46px] rounded-[10px] border border-[color:var(--ld-border)] bg-[var(--ld-surface)] px-3.5 py-2.5 text-base text-[color:var(--ld-text)] sm:text-[15px] placeholder:text-[color:var(--ld-faint)] focus:border-[color:var(--ld-text)] focus:outline-none focus:ring-2 focus:ring-[color:var(--ld-text)]/10 aria-[invalid=true]:border-[color:var(--ld-accent)]';
const LABEL = 'mb-1.5 block text-sm font-semibold text-[color:var(--ld-text)]';
const OPTIONAL = <span className="font-normal text-[color:var(--ld-faint)]"> (optional)</span>;

type Values = Record<string, string | boolean>;
const START: Record<LeadKind, Values> = {
  PARTNER: { name: '', email: '', phone: '', role: '', company: '', website: '', partnerType: '', budget: '', timeline: '', message: '', canContact: false },
  STORY: { name: '', email: '', phone: '', role: '', company: '', website: '', city: '', stage: '', channel: 'BOTH', headline: '', story: '', traction: '', links: '', canContact: false, confirmTrue: false },
};

export default function LeadForm({ kind }: { kind: LeadKind }) {
  const [v, setV] = useState<Values>(START[kind]);
  const [problem, setProblem] = useState<{ field: string; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const token = useRef('');
  const trap = useRef<HTMLInputElement>(null);
  // A check works once: bump this after each attempt so the widget starts a fresh one.
  const [checkRound, setCheckRound] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  // The form is tall and the thank-you is short: bring it into view, or the reader is left looking at the footer.
  useEffect(() => { if (done !== null) doneRef.current?.scrollIntoView({ block: 'center' }); }, [done]);

  const set = (name: string, value: string | boolean) => { setV((old) => ({ ...old, [name]: value })); if (problem?.field === name) setProblem(null); };
  const show = (p: { field: string; error: string }) => {
    setProblem(p);
    requestAnimationFrame(() => (formRef.current?.querySelector(`[name="${p.field}"]`) as HTMLElement | null)?.focus());
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const payload = { kind, ...v };
    const checked = cleanLead(payload);
    if (!checked.ok) { show(checked); return; }
    setBusy(true); setProblem(null);
    try {
      const res = await fetch('/api/leads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, company_website: trap.current?.value ?? '', turnstileToken: token.current }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) setDone(String(data.reference ?? ''));
      else show({ field: data.field ?? 'form', error: data.error || 'We couldn’t send that. Please try again.' });
    } catch {
      show({ field: 'form', error: 'We couldn’t send that. Check your connection and try again.' });
    } finally {
      token.current = ''; setCheckRound((r) => r + 1);
      setBusy(false);
    }
  };

  if (done !== null) {
    return (
      <div ref={doneRef} role="status" className="self-start rounded-3xl border border-[color:var(--ld-border)] bg-[var(--ld-surface)] p-6 sm:p-8">
        <CheckCircle2 className="h-9 w-9 text-green-600" aria-hidden />
        <h2 className="mt-4 font-sora text-2xl font-bold tracking-[-0.02em]">{kind === 'PARTNER' ? 'Thank you. We have your request.' : 'Thank you. We have your story.'}</h2>
        <p className="mt-2 text-[15px] leading-relaxed text-[color:var(--ld-muted)]">Someone from the team will read it and reply by email. We also sent you a short confirmation.</p>
        {done && <p className="mt-4 inline-block rounded-full bg-[var(--ld-inner)] px-3.5 py-1.5 text-sm font-semibold">Your reference: {done}</p>}
      </div>
    );
  }

  const err = (name: string) => (problem?.field === name ? <p id={`${name}-error`} role="alert" className="mt-1.5 text-[13px] font-medium text-[color:var(--ld-accent)]">{problem.error}</p> : null);
  const input = (name: string, label: React.ReactNode, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label htmlFor={`lead-${name}`} className={LABEL}>{label}</label>
      <input id={`lead-${name}`} name={name} value={String(v[name] ?? '')} onChange={(e) => set(name, e.target.value)}
        aria-invalid={problem?.field === name} aria-describedby={problem?.field === name ? `${name}-error` : undefined} className={FIELD} {...props} />
      {err(name)}
    </div>
  );
  const select = (name: string, label: string, opts: { values: string[]; label: Record<string, string> }, placeholder = 'Choose…') => (
    <div>
      <label htmlFor={`lead-${name}`} className={LABEL}>{label}</label>
      <select id={`lead-${name}`} name={name} value={String(v[name] ?? '')} onChange={(e) => set(name, e.target.value)} aria-invalid={problem?.field === name} className={FIELD}>
        <option value="">{placeholder}</option>
        {opts.values.map((o) => <option key={o} value={o}>{opts.label[o]}</option>)}
      </select>
      {err(name)}
    </div>
  );
  const area = (name: string, label: React.ReactNode, max: number, rows: number, placeholder: string) => (
    <div>
      <label htmlFor={`lead-${name}`} className={LABEL}>{label}</label>
      <textarea id={`lead-${name}`} name={name} rows={rows} maxLength={max} value={String(v[name] ?? '')} onChange={(e) => set(name, e.target.value)}
        placeholder={placeholder} aria-invalid={problem?.field === name} className={`${FIELD} resize-y`} />
      <p className="mt-1 text-right text-xs tabular-nums text-[color:var(--ld-faint)]">{String(v[name] ?? '').length.toLocaleString('en-IN')} / {max.toLocaleString('en-IN')}</p>
      {err(name)}
    </div>
  );
  const tick = (name: string, label: string) => (
    <div>
      <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed text-[color:var(--ld-muted)]">
        <input type="checkbox" name={name} checked={v[name] === true} onChange={(e) => set(name, e.target.checked)} aria-invalid={problem?.field === name}
          className="mt-0.5 h-5 w-5 shrink-0 rounded border-[color:var(--ld-strong)] text-[color:var(--ld-button)] focus:ring-[color:var(--ld-text)]/20" />
        <span>{label}</span>
      </label>
      {err(name)}
    </div>
  );
  const group = (title: string, children: React.ReactNode) => (
    <fieldset className="space-y-4">
      <legend className="mb-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[color:var(--ld-faint)]">{title}</legend>
      {children}
    </fieldset>
  );
  const pair = 'grid grid-cols-1 gap-4 sm:grid-cols-2';

  return (
    <form ref={formRef} onSubmit={submit} noValidate className="space-y-7 rounded-3xl border border-[color:var(--ld-border)] bg-[var(--ld-surface)] p-5 sm:p-8">
      {/* A field people never see or reach. Only a script fills it, and the server quietly drops what it sends. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Company website (leave this empty)<input ref={trap} type="text" name="company_website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>

      {group('About you', <>
        <div className={pair}>
          {input('name', 'Your name', { autoComplete: 'name', maxLength: LEAD_LIMITS.name[1] })}
          {input('role', <>Your role{OPTIONAL}</>, { autoComplete: 'organization-title', maxLength: LEAD_LIMITS.role[1], placeholder: kind === 'STORY' ? 'Founder' : 'Marketing lead' })}
        </div>
        <div className={pair}>
          {input('email', kind === 'PARTNER' ? 'Work email' : 'Email', { type: 'email', inputMode: 'email', autoComplete: 'email', maxLength: 254, placeholder: 'you@company.com' })}
          {input('phone', <>Phone{OPTIONAL}</>, { type: 'tel', inputMode: 'tel', autoComplete: 'tel', maxLength: LEAD_LIMITS.phone[1], placeholder: '+91 98765 43210' })}
        </div>
      </>)}

      {kind === 'PARTNER' ? (
        <>
          {group('Your company', <div className={pair}>
            {input('company', 'Company', { autoComplete: 'organization', maxLength: LEAD_LIMITS.company[1] })}
            {input('website', <>Website{OPTIONAL}</>, { inputMode: 'url', autoComplete: 'url', maxLength: LEAD_LIMITS.website[1], placeholder: 'yourcompany.com' })}
          </div>)}
          {group('Your request', <>
            {select('partnerType', 'What kind of partnership?', ADVERTISE_OPEN ? PARTNER_TYPES : { ...PARTNER_TYPES, values: PARTNER_TYPES.values.filter((t) => t !== 'ADVERTISING') })}
            <div className={pair}>
              {select('budget', 'Budget', BUDGET_RANGES)}
              {select('timeline', 'When?', TIMELINES)}
            </div>
            {area('message', 'What do you have in mind?', LEAD_LIMITS.message[1], 5, 'What you want to do, who you want to reach, and anything we should know.')}
          </>)}
        </>
      ) : (
        <>
          {group('Your startup', <>
            <div className={pair}>
              {input('company', 'Startup name', { autoComplete: 'organization', maxLength: LEAD_LIMITS.company[1] })}
              {input('website', 'Website', { inputMode: 'url', autoComplete: 'url', maxLength: LEAD_LIMITS.website[1], placeholder: 'yourstartup.com' })}
            </div>
            <div className={pair}>
              {input('city', <>City{OPTIONAL}</>, { autoComplete: 'address-level2', maxLength: LEAD_LIMITS.city[1], placeholder: 'Bengaluru' })}
              {select('stage', 'Stage', STORY_STAGES)}
            </div>
          </>)}
          {group('Your story', <>
            {select('channel', 'Where would you like to be featured?', STORY_CHANNELS)}
            {input('headline', 'Your story in one line', { maxLength: LEAD_LIMITS.headline[1], placeholder: 'How we got our first 1,000 farmers on WhatsApp' })}
            {area('story', 'The story', LEAD_LIMITS.story[1], 7, 'What you are building, why, and what has happened so far. Plain words are best.')}
            {area('traction', <>Proof or traction{OPTIONAL}</>, LEAD_LIMITS.traction[1], 3, 'Users, revenue, funding, awards. Only what you can show.')}
            {area('links', <>Links{OPTIONAL}</>, 600, 2, 'Up to three links, one per line: a product page, a demo, press.')}
          </>)}
        </>
      )}

      <div className="space-y-3 border-t border-[color:var(--ld-border)] pt-5">
        {kind === 'STORY' && tick('confirmTrue', 'What I have written is true, and it is mine to share.')}
        {tick('canContact', 'Udyaibase may contact me about this request. My details are used for this only.')}
      </div>

      <div className="flex justify-start empty:hidden">
        <TurnstileWidget key={checkRound} onSuccess={(t) => { token.current = t; }} onExpire={() => { token.current = ''; }} />
      </div>

      {problem?.field === 'form' && <p role="alert" className="text-sm font-semibold text-[color:var(--ld-accent)]">{problem.error}</p>}

      <button type="submit" disabled={busy} className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[var(--ld-button)] px-7 text-[15px] font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-60 sm:w-auto">
        {busy ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Sending…</> : kind === 'PARTNER' ? 'Send request →' : 'Send my story →'}
      </button>
    </form>
  );
}
