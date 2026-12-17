'use client';

import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { notify } from '@/components/Toast';
import { ask } from '@/components/Ask';
import { setFounderAccessAction } from './actions';
import type { FounderDetail } from './types';

const HOW: Record<string, string> = {
  EMAIL: 'a code sent to a work email',
  DNS: 'a DNS record',
  STARTUP: 'owning a verified startup',
  ADMIN: 'approval by our team',
};

/**
 * Whether this founder can use the founder portal. It opens only once they prove a company domain; until then every
 * page sends them to the proof screen. Our team can open it by hand for a real founder who can use neither a work
 * email nor DNS, and can close it again.
 */
export default function FounderPortalAccess({ founder, onChanged }: { founder: FounderDetail; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const open = !!founder.accessVerifiedAt;

  const change = async (grant: boolean) => {
    const sure = await ask(grant
      ? { title: `Open the founder portal for ${founder.name}?`, message: 'They skip the company-domain proof. Do this only after checking the company another way (a call, a registration document).', confirmLabel: 'Open portal' }
      : { title: `Close the founder portal for ${founder.name}?`, message: 'They go back to the proof screen and can’t use the portal until they prove a company domain. Their listings are not deleted.', confirmLabel: 'Close portal', danger: true });
    if (!sure) return;
    setBusy(true);
    const r = await setFounderAccessAction(founder.id, grant);
    setBusy(false);
    if (!r.success) { notify(r.error || 'Couldn’t change portal access.'); return; }
    notify(grant ? 'Portal opened.' : 'Portal closed.');
    onChanged();
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white font-jakarta">
          {open ? <ShieldCheck className="w-4 h-4 text-green-600" aria-hidden /> : <KeyRound className="w-4 h-4 text-amber-600" aria-hidden />}
          Founder portal access
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 font-jakarta">
          {open
            ? <>Open since {new Date(founder.accessVerifiedAt!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}, by {HOW[founder.accessMethod ?? ''] ?? 'proof of a company domain'}{founder.accessDomain ? <> ({founder.accessDomain})</> : null}.</>
            : <>Not open. This founder hasn’t proven a company domain yet{founder.accessDomain ? <> (they entered {founder.accessDomain})</> : null}. Team members and co-founders of another founder get in through that founder instead.</>}
        </p>
      </div>
      <button type="button" onClick={() => change(!open)} disabled={busy}
        className={`shrink-0 px-4 py-2 rounded-lg text-sm font-semibold font-jakarta disabled:opacity-50 ${open ? 'bg-red-600 hover:bg-red-700 text-white' : 'border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
        {busy ? 'Saving…' : open ? 'Close portal' : 'Open portal by hand'}
      </button>
    </div>
  );
}
