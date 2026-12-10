'use client';

import { useRef, useState } from 'react';
import TurnstileWidget from '@/components/shared/TurnstileWidget';
import {
  PRIVACY_KINDS, PRIVACY_KIND_LABEL, PRIVACY_PORTALS, PRIVACY_PORTAL_LABEL, validatePrivacyRequest, type PrivacyKind,
} from '@udyaibase/utils/privacy-requests';

const input = 'w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-brand focus:border-transparent';
const label = 'block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5';

export default function PrivacyRequestForm() {
  const [form, setForm] = useState({ kind: '' as PrivacyKind | '', name: '', email: '', portal: '', details: '', nomineeName: '', nomineeEmail: '', nomineeRelation: '' });
  const [problem, setProblem] = useState<{ field: string; error: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string; due: string } | null>(null);
  const token = useRef('');
  const [round, setRound] = useState(0);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (problem?.field === k) setProblem(null);
  };
  const err = (field: string) => (problem?.field === field ? { 'aria-invalid': true, 'aria-describedby': 'privacy-form-error' } : {});

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const checked = validatePrivacyRequest(form);
    if (!checked.ok) { setProblem({ field: checked.field, error: checked.error }); document.getElementById(`pr-${checked.field}`)?.focus(); return; }
    setBusy(true); setProblem(null);
    try {
      const res = await fetch('/api/privacy-request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, turnstileToken: token.current }) });
      const data = await res.json().catch(() => ({}));
      token.current = ''; setRound((r) => r + 1);
      if (!res.ok || !data.success) { setProblem({ field: data.field || 'form', error: data.error || 'We couldn’t send your request. Please try again.' }); return; }
      setDone({ reference: data.reference, due: new Date(data.dueAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) });
    } catch {
      setProblem({ field: 'form', error: 'We couldn’t reach the server. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div role="status" ref={(el) => { el?.scrollIntoView({ block: 'center' }); }} className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-5">
        <h2 className="font-sora font-bold text-lg text-navy dark:text-white">Request received</h2>
        <p className="text-sm text-gray-700 dark:text-gray-300 mt-1.5">
          Your reference is <strong>{done.reference}</strong>. We will reply by <strong>{done.due}</strong> and have emailed you a confirmation.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5 rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:p-6">
      <div>
        <label htmlFor="pr-kind" className={label}>What do you need? <span className="text-red-500">*</span></label>
        <select id="pr-kind" className={input} value={form.kind} onChange={set('kind')} {...err('kind')}>
          <option value="">Choose…</option>
          {PRIVACY_KINDS.map((k) => <option key={k} value={k}>{PRIVACY_KIND_LABEL[k]}</option>)}
        </select>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="pr-name" className={label}>Your name <span className="text-red-500">*</span></label>
          <input id="pr-name" className={input} value={form.name} onChange={set('name')} autoComplete="name" maxLength={100} {...err('name')} />
        </div>
        <div>
          <label htmlFor="pr-email" className={label}>Email you use with Udyaibase <span className="text-red-500">*</span></label>
          <input id="pr-email" type="email" className={input} value={form.email} onChange={set('email')} autoComplete="email" maxLength={200} {...err('email')} />
        </div>
      </div>
      <div>
        <label htmlFor="pr-portal" className={label}>Which part of Udyaibase is it about?</label>
        <select id="pr-portal" className={input} value={form.portal} onChange={set('portal')}>
          <option value="">Not sure, or all of it</option>
          {PRIVACY_PORTALS.map((p) => <option key={p} value={p}>{PRIVACY_PORTAL_LABEL[p]}</option>)}
        </select>
      </div>

      {form.kind === 'NOMINATION' && (
        <fieldset className="rounded-xl border border-gray-200 dark:border-gray-700 p-4 space-y-4">
          <legend className="px-1 text-sm font-semibold text-navy dark:text-white">Your nominee</legend>
          <p className="text-xs text-gray-600 dark:text-gray-400">The person who may use your rights over your data if you die or become unable to act. You can change or remove them any time with a new request.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="pr-nomineeName" className={label}>Nominee’s name <span className="text-red-500">*</span></label>
              <input id="pr-nomineeName" className={input} value={form.nomineeName} onChange={set('nomineeName')} maxLength={100} {...err('nomineeName')} />
            </div>
            <div>
              <label htmlFor="pr-nomineeEmail" className={label}>Nominee’s email <span className="text-red-500">*</span></label>
              <input id="pr-nomineeEmail" type="email" className={input} value={form.nomineeEmail} onChange={set('nomineeEmail')} maxLength={200} {...err('nomineeEmail')} />
            </div>
          </div>
          <div>
            <label htmlFor="pr-nomineeRelation" className={label}>Their relationship to you</label>
            <input id="pr-nomineeRelation" className={input} value={form.nomineeRelation} onChange={set('nomineeRelation')} maxLength={60} placeholder="For example: spouse, parent, business partner" />
          </div>
        </fieldset>
      )}

      <div>
        <label htmlFor="pr-details" className={label}>
          Details {form.kind && !['NOMINATION', 'ACCESS', 'ERASURE'].includes(form.kind) ? <span className="text-red-500">*</span> : <span className="font-normal text-gray-500">(optional)</span>}
        </label>
        <textarea id="pr-details" rows={4} className={input} value={form.details} onChange={set('details')} maxLength={3000} placeholder="What should we correct, delete or look into?" {...err('details')} />
      </div>

      <TurnstileWidget key={round} onSuccess={(t) => { token.current = t; }} onExpire={() => { token.current = ''; }} />

      {problem && <p id="privacy-form-error" role="alert" className="text-sm text-red-700 dark:text-red-400">{problem.error}</p>}
      <button type="submit" disabled={busy} className="btn-brand w-full justify-center disabled:opacity-60">{busy ? 'Sending…' : 'Send request'}</button>
      <p className="text-xs text-gray-500 dark:text-gray-400">
        We use these details only to handle your request. If you are not satisfied with our reply, you may complain to the Data Protection Board of India.
      </p>
    </form>
  );
}
