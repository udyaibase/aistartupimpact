'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Flag, Link2, Mail, MoreHorizontal, Share2 } from 'lucide-react';
import ReportButton from '@/components/ReportButton';
import { LinkedInLogo, WhatsAppLogo, XLogo } from '@/components/founder/SocialLogos';

/**
 * The "more" menu in a startup's or an AI tool's page header (the three dots): share the page, copy its address, or
 * report it. One menu for both, so the two kinds of page behave the same; `kind` says which it is on.
 * Sharing opens that service's own share page with the address filled in; nothing is sent until the visitor
 * confirms it there. Each shared address is tagged so we can see where visits come from, and a share is counted.
 */
function tagged(base: string, medium: string, campaign: string): string {
  try {
    const u = new URL(base);
    u.searchParams.set('utm_source', 'udyaibase');
    u.searchParams.set('utm_medium', medium);
    u.searchParams.set('utm_campaign', campaign);
    return u.toString();
  } catch {
    return base;
  }
}

export default function StartupMenu({ url, name, tagline, startupId, slug, kind = 'startup' }: { url: string; name: string; tagline?: string | null; /** The startup's id, or the tool's when kind is 'tool'. */ startupId: string; slug: string; kind?: 'startup' | 'tool' }) {
  const entityType = kind === 'tool' ? 'TOOL' : 'STARTUP';
  const campaign = kind === 'tool' ? 'tool_share' : 'startup_share';
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reporting, setReporting] = useState(false);
  // The phone's own share sheet, where there is one.
  const [canShare, setCanShare] = useState(false);
  // The menu hangs from the button's right edge; on a phone that can run off the left of the screen, so it is nudged
  // back by this many pixels to keep a margin.
  const [nudge, setNudge] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const text = tagline ? `${name}: ${tagline}` : name;

  // Touch devices have a good share sheet of their own; a desktop browser's is sparse, so it isn't offered there.
  useEffect(() => { setCanShare(typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches); }, []);

  useEffect(() => {
    if (!open) return;
    if (wrap.current) {
      const r = wrap.current.getBoundingClientRect();
      const width = Math.min(240, window.innerWidth - 32);
      setNudge(Math.max(0, 12 - (r.right - width)));
    }
    const outside = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  const count = (medium: string) => {
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ entityType, entityId: startupId, eventType: 'SHARE', utmMedium: medium }), keepalive: true }).catch(() => {});
  };

  const nativeShare = async () => {
    setOpen(false);
    try { await navigator.share({ title: name, text, url: tagged(url, 'native', campaign) }); count('native'); } catch { /* closed without sharing */ }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(tagged(url, 'link', campaign));
      setCopied(true);
      count('link');
      setTimeout(() => { setCopied(false); setOpen(false); }, 1500);
    } catch { /* the address is still in the address bar */ }
  };

  const t = encodeURIComponent(text);
  const u = (medium: string) => encodeURIComponent(tagged(url, medium, campaign));
  const targets = [
    { key: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u('whatsapp')}`, icon: <WhatsAppLogo className="h-[18px] w-[18px] text-[#25D366]" /> },
    { key: 'linkedin', label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u('linkedin')}`, icon: <LinkedInLogo className="h-[18px] w-[18px] text-[#0A66C2]" /> },
    { key: 'twitter', label: 'X', href: `https://x.com/intent/post?text=${t}&url=${u('twitter')}`, icon: <XLogo className="h-4 w-4 text-gray-900 dark:text-white" /> },
    { key: 'email', label: 'Email', href: `mailto:?subject=${encodeURIComponent(name)}&body=${t}%0A${u('email')}`, icon: <Mail className="h-[18px] w-[18px] text-gray-600 dark:text-gray-300" aria-hidden /> },
  ];
  const row = 'flex w-full min-h-[44px] items-center gap-3 px-3 text-left text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800';
  const slot = 'flex w-5 justify-center';
  const grey = 'h-[18px] w-[18px] text-gray-600 dark:text-gray-300';

  return (
    <div ref={wrap} className="relative">
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`Share or report ${name}`} title="More options"
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-200 hover:border-gray-400 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>

      {open && (
        <div role="menu" aria-label={`Options for ${name}`}
          style={{ right: -nudge }}
          className={`absolute top-full z-dropdown mt-2 w-60 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 pb-1 shadow-xl font-jakarta`}>
          <p className="px-3 pb-1 pt-2.5 text-xs font-medium text-gray-500 dark:text-gray-400" aria-hidden>Share</p>
          {canShare && (
            <button type="button" role="menuitem" onClick={nativeShare} className={row}>
              <span className={slot}><Share2 className={grey} aria-hidden /></span> Share…
            </button>
          )}
          {targets.map((s) => (
            <a key={s.key} role="menuitem" href={s.href} target="_blank" rel="noopener noreferrer" onClick={() => { count(s.key); setOpen(false); }} className={row}>
              <span className={slot}>{s.icon}</span> {s.label}
            </a>
          ))}
          <button type="button" role="menuitem" onClick={copy} className={row}>
            <span className={slot}>{copied ? <Check className="h-[18px] w-[18px] text-green-600" aria-hidden /> : <Link2 className={grey} aria-hidden />}</span>
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
          </button>

          <div className="mt-1 border-t border-gray-100 dark:border-gray-800 pt-1">
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setReporting(true); }} className={`${row} text-red-700 dark:text-red-400`}>
              <span className={slot}><Flag className="h-[18px] w-[18px]" aria-hidden /></span> {kind === 'tool' ? 'Report this tool' : 'Report this startup'}
            </button>
          </div>
        </div>
      )}

      <ReportButton entityType={entityType} entityId={startupId} entityName={name} entitySlug={slug} control={{ open: reporting, onClose: () => setReporting(false) }} />
    </div>
  );
}
