'use client';

/**
 * Before two-step sign-in can be set up, the server wants proof that it is really the account holder: the
 * password, or a 6-digit code emailed to them when the account has no password (Google sign-in). These two pieces
 * are shared by every settings page that offers the setup, so they all ask in the same way.
 */

export type Recheck = { kind: 'password' } | { kind: 'code'; otpToken: string };

export type SetupStart =
  | { ok: true; qrCode: string; secret: string }
  | { ok: false; error: string; recheck?: Recheck };

/**
 * Asks the server to start the setup. `proof` is what the person typed for the current `recheck` (nothing on the
 * first try). When the server wants proof, the answer carries which kind: for a code, the code is emailed here and
 * the token that goes back with it is returned.
 */
export async function startTwoStepSetup(apiBasePath: string, recheck: Recheck | null, proof: string): Promise<SetupStart> {
  const post = (body: Record<string, unknown>) =>
    fetch(`${apiBasePath}/2fa-setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (res) => ({ status: res.status, data: await res.json().catch(() => ({})) }));

  const sent = recheck?.kind === 'password' ? { password: proof } : recheck?.kind === 'code' ? { otpToken: recheck.otpToken, code: proof.trim() } : {};
  const { data } = await post({ action: 'generate', ...sent });
  if (data.success) return { ok: true, qrCode: data.qrCode, secret: data.secret };

  if (data.needs === 'password') {
    // First ask: no error yet, just show the field. A wrong password comes back with its message.
    return { ok: false, error: recheck ? data.error || 'Incorrect password' : '', recheck: { kind: 'password' } };
  }
  if (data.needs === 'code') {
    if (recheck?.kind === 'code') return { ok: false, error: data.error || 'Incorrect code', recheck };
    const code = await post({ action: 'request-code' });
    if (!code.data.success) return { ok: false, error: code.data.error || 'Could not send the code. Try again.' };
    return { ok: false, error: '', recheck: { kind: 'code', otpToken: code.data.otpToken } };
  }
  return { ok: false, error: data.error || 'Failed to start setup' };
}

/** The field that asks for the proof, shown above the setup button once the server has asked for it. */
export function TwoStepRecheckField({ recheck, value, onChange }: { recheck: Recheck; value: string; onChange: (v: string) => void }) {
  const isCode = recheck.kind === 'code';
  return (
    <div className="mb-4 text-left">
      <label htmlFor="two-step-recheck" className="mb-1.5 block text-sm font-semibold text-gray-900 dark:text-white">
        {isCode ? 'Enter the code we emailed you' : 'Confirm your password'}
      </label>
      <input
        id="two-step-recheck"
        type={isCode ? 'text' : 'password'}
        inputMode={isCode ? 'numeric' : undefined}
        autoComplete={isCode ? 'one-time-code' : 'current-password'}
        maxLength={isCode ? 6 : 200}
        value={value}
        onChange={(e) => onChange(isCode ? e.target.value.replace(/\D/g, '') : e.target.value)}
        placeholder={isCode ? '6-digit code' : 'Your password'}
        autoFocus
        className="w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-base text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white dark:focus:border-gray-300"
      />
      <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
        {isCode
          ? 'We sent a 6-digit code to your account email. It works for 10 minutes.'
          : 'This makes sure it is really you before two-step sign-in is turned on.'}
      </p>
    </div>
  );
}
