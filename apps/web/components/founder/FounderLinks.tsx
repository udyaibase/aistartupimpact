'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Globe, Lock } from 'lucide-react';
import { GitHubLogo, LinkedInLogo, XLogo } from '@/components/founder/SocialLogos';

/**
 * A founder's LinkedIn, X, GitHub and website links. They are not part of the page: they are asked for after it
 * loads, and the server gives them only to a signed-in member. A signed-out visitor (or a script reading the page)
 * gets nothing but a note that the links are for members.
 */
type FounderLink = { key: string; label: string; href: string };
type State = { status: 'loading' } | { status: 'locked' } | { status: 'ready'; links: FounderLink[] };

// One request per profile, shared by the two places the links appear.
const asked = new Map<string, Promise<State>>();
function ask(handle: string): Promise<State> {
  let p = asked.get(handle);
  if (!p) {
    p = fetch(`/api/founders/${encodeURIComponent(handle)}/links`, { cache: 'no-store' })
      .then(async (r) => (r.ok ? { status: 'ready' as const, links: ((await r.json()).links ?? []) as FounderLink[] } : { status: 'locked' as const }))
      .catch(() => ({ status: 'locked' as const }));
    asked.set(handle, p);
  }
  return p;
}

const icon = (key: string) =>
  key === 'linkedin' ? <LinkedInLogo className="h-[18px] w-[18px] text-[#0A66C2]" />
  : key === 'x' ? <XLogo className="h-4 w-4 text-gray-900 dark:text-white" />
  : key === 'github' ? <GitHubLogo className="h-[18px] w-[18px] text-gray-900 dark:text-white" />
  : <Globe className="h-[18px] w-[18px] text-gray-700 dark:text-gray-200" aria-hidden />;

/** "linkedin.com/in/asha" from a full address, for showing a link as text. */
const shortUrl = (href: string) => href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

export default function FounderLinks({ handle, firstName, variant, cardClass = '' }: { handle: string; firstName: string; variant: 'icons' | 'list'; cardClass?: string }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => { let on = true; ask(handle).then((s) => { if (on) setState(s); }); return () => { on = false; }; }, [handle]);

  if (variant === 'icons') {
    if (state.status !== 'ready' || state.links.length === 0) return null;
    return (
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {state.links.map((l) => (
          <a key={l.key} href={l.href} target="_blank" rel="noopener noreferrer nofollow" title={`${firstName} on ${l.label}`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:border-gray-400 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            {icon(l.key)}
            <span className="sr-only">{firstName} on {l.label} (opens in a new tab)</span>
          </a>
        ))}
      </div>
    );
  }

  if (state.status === 'loading') return null;
  if (state.status === 'locked') {
    return (
      <div className={`${cardClass} p-5`}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Links</h2>
        <p className="mt-2 flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {firstName}’s links are shown to signed-in members only.
        </p>
      </div>
    );
  }
  if (state.links.length === 0) return null;
  return (
    <div className={`${cardClass} p-5`}>
      <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Links</h2>
      <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800">
        {state.links.map((l) => (
          <li key={l.key}>
            <a href={l.href} target="_blank" rel="noopener noreferrer nofollow" className="group flex min-h-[44px] items-center gap-2.5 py-1.5 text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200">{icon(l.key)}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-gray-900 dark:text-white group-hover:text-brand">{l.label}</span>
                <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{shortUrl(l.href)}</span>
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
