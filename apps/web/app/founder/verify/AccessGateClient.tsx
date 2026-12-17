'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import CodeInput from '@/components/ui/CodeInput';
import { Check, Copy, Loader2, Mail, ShieldCheck } from 'lucide-react';

type Props = { signedInAs: string; initialDomain: string | null; initialDnsValue: string | null; initialEmailHint: string | null; /** Where to go once the gate is passed. */ returnTo?: string };
type ApiResult = { success?: boolean; error?: string; field?: string; domain?: string; emailHint?: string | null; dnsRecord?: { value: string } | null; cooldown?: number; retryAfter?: number; proven?: boolean; redirect?: string };

async function call(body: Record<string, unknown>): Promise<ApiResult> {
  try {
    const res = await fetch('/api/founder/access', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return (await res.json().catch(() => ({ error: 'Something went wrong. Please try again.' }))) as ApiResult;
  } catch {
    return { error: 'You seem to be offline. Check your connection and try again.' };
  }
}

const input = 'w-full min-h-[44px] rounded-[10px] border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 px-3.5 text-[15px] text-gray-900 dark:text-gray-100 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 aria-[invalid=true]:border-red-500';
const primary = 'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[10px] bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-[15px] font-semibold hover:bg-gray-800 dark:hover:bg-gray-100 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-gray-900';
const quiet = 'min-h-[36px] text-[14px] font-semibold text-gray-700 dark:text-gray-300 hover:underline disabled:opacity-60 disabled:no-underline';

/**
 * Three small steps on one screen: company website, then proof by a code sent to a work email on that domain.
 * A DNS record is the second way, for companies with no mailbox on their domain. There is no skip.
 */
export default function AccessGateClient({ signedInAs, initialDomain, initialDnsValue, initialEmailHint, returnTo }: Props) {
  const [domain, setDomain] = useState<string | null>(initialDomain);
  const [dnsValue, setDnsValue] = useState<string | null>(initialDnsValue);
  const [website, setWebsite] = useState('');
  const [email, setEmail] = useState(initialEmailHint ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [method, setMethod] = useState<'email' | 'dns'>('email');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  useEffect(() => { headingRef.current?.focus(); }, [domain]);

  const done = (r: ApiResult) => {
    // On to where they were going (the page checked it is a founder-portal address). An unfinished profile is
    // caught by the portal layout, which leads to onboarding first.
    if (r.proven) { window.location.assign(returnTo || r.redirect || '/founder/dashboard'); return true; }
    return false;
  };
  const fail = (r: ApiResult) => setError({ field: r.field, text: r.error || 'Something went wrong. Please try again.' });

  async function start(e: React.FormEvent) {
    e.preventDefault();
    if (!website.trim()) { setError({ field: 'website', text: 'Enter your company’s website.' }); return; }
    setBusy('start'); setError(null);
    const r = await call({ step: 'start', website });
    setBusy(null);
    if (done(r)) return;
    if (!r.success || !r.domain) return fail(r);
    setDomain(r.domain); setDnsValue(r.dnsRecord?.value ?? null); setEmail(r.emailHint ?? ''); setCodeSent(false); setCode(''); setMethod('email');
  }

  async function send() {
    if (!email.trim()) { setError({ field: 'email', text: 'Enter your work email.' }); return; }
    setBusy('send'); setError(null);
    const r = await call({ step: 'send', email });
    setBusy(null);
    if (done(r)) return;
    if (r.retryAfter) setWait(r.retryAfter);
    if (!r.success) return fail(r);
    setCodeSent(true); setCode(''); setWait(r.cooldown ?? 60);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (code.replace(/\D/g, '').length !== 6) { setError({ field: 'code', text: 'Enter the 6-digit code from the email.' }); return; }
    setBusy('verify'); setError(null);
    const r = await call({ step: 'verify', email, code });
    setBusy(null);
    if (!done(r)) fail(r);
  }

  async function checkDns() {
    setBusy('dns'); setError(null);
    const r = await call({ step: 'dns' });
    setBusy(null);
    if (!done(r)) fail(r);
  }

  async function copy() {
    if (!dnsValue) return;
    try { await navigator.clipboard.writeText(dnsValue); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard unavailable: the value is selectable */ }
  }

  async function signOut() {
    await fetch('/api/user/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    await fetch('/api/founder/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
    window.location.assign('/');
  }

  const errorFor = (field: string) => error && error.field === field
    ? <p id={`gate-${field}-error`} role="alert" className="text-[13px] text-red-700 dark:text-red-400">{error.text}</p>
    : null;
  const spinner = (key: string) => busy === key && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />;

  return (
    <div className="min-h-[100dvh] bg-[#F7F7F8] dark:bg-gray-950 font-jakarta">
      {/* No header or menu on purpose: nothing in the portal works until this is done. */}
      <main className="mx-auto max-w-[560px] px-4 py-10 sm:py-16">
        <div className="mb-6 space-y-3">
          <h1 ref={headingRef} tabIndex={-1} className="font-sora font-bold text-2xl sm:text-[28px] leading-tight text-gray-900 dark:text-white focus:outline-none">
            {domain ? `Confirm you work at ${domain}` : 'Verify your company'}
          </h1>
          <p className="text-[15px] text-gray-600 dark:text-gray-400 max-w-[52ch]">
            {domain
              ? 'We’ll email a 6-digit code to your work address.'
              : 'Enter your company website, then confirm it with your work email.'}
          </p>
        </div>

        <div className="rounded-[14px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:p-7 space-y-5">
          {error && !error.field && <p role="alert" className="rounded-[10px] border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-[14px] text-red-800 dark:text-red-300">{error.text}</p>}

          {!domain ? (
            <form noValidate onSubmit={start} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="gate-website" className="block text-[14px] font-semibold text-gray-900 dark:text-gray-100">Company website</label>
                <input id="gate-website" type="url" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} maxLength={300} placeholder="https://yourcompany.com"
                  value={website} onChange={(e) => setWebsite(e.target.value)} className={input}
                  aria-invalid={error?.field === 'website' || undefined} aria-describedby={error?.field === 'website' ? 'gate-website-error' : 'gate-website-help'} />
                {errorFor('website') ?? <p id="gate-website-help" className="text-[13px] text-gray-600 dark:text-gray-400">Your company’s own domain, not a social page.</p>}
              </div>
              <button type="submit" disabled={!!busy} className={primary}>{spinner('start')} Continue</button>
            </form>
          ) : method === 'email' ? (
            <form noValidate onSubmit={codeSent ? verify : (e) => { e.preventDefault(); void send(); }} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="gate-email" className="block text-[14px] font-semibold text-gray-900 dark:text-gray-100">Work email</label>
                <input id="gate-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={254} placeholder={`you@${domain}`}
                  value={email} onChange={(e) => { setEmail(e.target.value); setCodeSent(false); }} className={input}
                  aria-invalid={error?.field === 'email' || undefined} aria-describedby={error?.field === 'email' ? 'gate-email-error' : 'gate-email-help'} />
                {errorFor('email') ?? <p id="gate-email-help" className="text-[13px] text-gray-600 dark:text-gray-400">Must end in @{domain}.</p>}
              </div>

              {codeSent && (
                <div className="space-y-1.5">
                  <label htmlFor="gate-code" className="block text-[14px] font-semibold text-gray-900 dark:text-gray-100">6-digit code</label>
                  {/* The same six boxes as sign-up and every other code on the site. Typing again clears the red state. */}
                  <CodeInput id="gate-code" align="start" autoFocus label="6-digit code" value={code} disabled={busy !== null} invalid={error?.field === 'code'}
                    onChange={(v) => { setCode(v); if (error?.field === 'code') setError(null); }} />
                  {errorFor('code') ?? <p id="gate-code-help" className="flex items-center gap-1.5 text-[13px] text-gray-600 dark:text-gray-400"><Mail className="w-3.5 h-3.5" aria-hidden /> Sent to {email}. Expires in 10 minutes.</p>}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                <button type="submit" disabled={!!busy} className={primary}>{spinner(codeSent ? 'verify' : 'send')} {codeSent ? 'Verify and open the portal' : 'Send code'}</button>
                {codeSent && (
                  <button type="button" onClick={() => void send()} disabled={!!busy || wait > 0} className={quiet}>
                    {wait > 0 ? `Send again in ${wait}s` : 'Send the code again'}
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="text-[14px] leading-relaxed text-gray-700 dark:text-gray-300">
                Add this TXT record where <span className="font-semibold">{domain}</span>’s DNS is managed (for example GoDaddy, Cloudflare or Namecheap), then press Check. DNS changes can take from a few minutes to an hour.
              </p>
              <dl className="rounded-[10px] border border-gray-200 dark:border-gray-800 divide-y divide-gray-200 dark:divide-gray-800 text-[14px]">
                <div className="flex gap-3 px-3.5 py-2.5"><dt className="w-16 shrink-0 text-gray-600 dark:text-gray-400">Type</dt><dd className="font-mono text-gray-900 dark:text-gray-100">TXT</dd></div>
                <div className="flex gap-3 px-3.5 py-2.5"><dt className="w-16 shrink-0 text-gray-600 dark:text-gray-400">Name</dt><dd className="font-mono text-gray-900 dark:text-gray-100">@</dd></div>
                <div className="flex items-start gap-3 px-3.5 py-2.5">
                  <dt className="w-16 shrink-0 text-gray-600 dark:text-gray-400">Value</dt>
                  <dd className="min-w-0 flex-1 font-mono break-all text-gray-900 dark:text-gray-100">{dnsValue}</dd>
                  <button type="button" onClick={() => void copy()} className="shrink-0 inline-flex items-center gap-1 min-h-[28px] px-2 rounded-[8px] border border-gray-300 dark:border-gray-700 text-[13px] font-semibold text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800">
                    {copied ? <Check className="w-3.5 h-3.5" aria-hidden /> : <Copy className="w-3.5 h-3.5" aria-hidden />}{copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </dl>
              {errorFor('dns')}
              <button type="button" onClick={() => void checkDns()} disabled={!!busy} className={primary}>{spinner('dns')} Check DNS record</button>
            </div>
          )}

          {domain && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-gray-200 dark:border-gray-800 pt-4">
              <button type="button" disabled={!!busy} onClick={() => { setError(null); setMethod(method === 'email' ? 'dns' : 'email'); }} className={quiet}>
                {method === 'email' ? 'No work email? Use a DNS record' : 'Use a work email'}
              </button>
              <button type="button" disabled={!!busy} onClick={() => { setError(null); setWebsite(''); setDomain(null); }} className={quiet}>Change website</button>
            </div>
          )}
        </div>

        <p className="mt-5 text-[13px] text-gray-600 dark:text-gray-400">
          Signed in as {signedInAs}. <button type="button" onClick={() => void signOut()} className="font-semibold text-gray-900 dark:text-gray-100 hover:underline">Sign out</button>
          {' · '}
          <Link href="/" className="font-semibold text-gray-900 dark:text-gray-100 hover:underline">Back to Udyaibase</Link>
        </p>
      </main>
    </div>
  );
}
