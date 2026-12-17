'use client';

import { useState } from 'react';
import { ExternalLink, EyeOff, Globe } from 'lucide-react';
import { notify } from '@/components/Toast';
import { askText } from '@/components/Ask';
import { setFounderPageHiddenAction } from './actions';
import type { FounderDetail } from './types';

const WEB = (process.env.NEXT_PUBLIC_WEB_URL || 'https://udyaibase.com').replace(/\/$/, '');

/**
 * The founder's public page (/founders/<handle> on the website): whether our team has taken it down, and the control
 * to take it down or put it back. The founder's own "Show my profile publicly" switch is separate, and so is whether
 * they have anything public yet; this only shows and changes our team's hold.
 */
export default function FounderPublicPage({ founder, onChanged }: { founder: FounderDetail; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const hidden = !!founder.profileHiddenAt;

  const change = async (hide: boolean) => {
    let reason: string | undefined;
    if (hide) {
      const typed = await askText({ title: `Take down ${founder.name}’s public page`, message: 'It stops showing everywhere on the site, and the founder is told in their portal.', label: 'Reason to share with the founder', multiline: true });
      if (typed === null) return;
      reason = typed || undefined;
    }
    setBusy(true);
    const r = await setFounderPageHiddenAction(founder.id, hide, reason);
    setBusy(false);
    if (!r.success) { notify(r.error || 'Couldn’t change the page.'); return; }
    notify(hide ? 'Public page taken down.' : 'Public page restored.');
    onChanged();
  };

  return (
    <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 p-5 flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white font-jakarta">
          {hidden ? <EyeOff className="w-4 h-4 text-red-600" aria-hidden /> : <Globe className="w-4 h-4 text-gray-400" aria-hidden />}
          Public founder page
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 font-jakarta">
          {hidden
            ? <>Taken down by our team on {new Date(founder.profileHiddenAt!).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{founder.profileHiddenReason ? <>: {founder.profileHiddenReason}</> : '.'}</>
            : <>Not held by our team. It shows when the founder has an approved listing or a published story and hasn’t hidden it themselves.</>}
        </p>
        {founder.handle && (
          <a href={`${WEB}/founders/${founder.handle}`} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand">
            /founders/{founder.handle} <ExternalLink className="w-3 h-3" aria-hidden />
          </a>
        )}
      </div>
      <button type="button" onClick={() => change(!hidden)} disabled={busy}
        className={`shrink-0 px-4 py-2 rounded-lg text-sm font-semibold font-jakarta disabled:opacity-50 ${hidden ? 'border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white hover:bg-gray-50 dark:hover:bg-gray-800' : 'bg-red-600 hover:bg-red-700 text-white'}`}>
        {busy ? 'Saving…' : hidden ? 'Put page back' : 'Take page down'}
      </button>
    </div>
  );
}
