'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Check, Flag, Link2, Mail, MoreHorizontal, PencilLine, Share2 } from 'lucide-react';
import ReportButton from '@/components/ReportButton';
import { LinkedInLogo, WhatsAppLogo, XLogo } from './SocialLogos';

/**
 * The "more" menu on a founder's public page (the three dots): share the page, copy its address, edit it if it's
 * yours, or report it. Sharing opens that service's own share page with the address filled in; nothing is sent
 * until the visitor confirms it there.
 */
export default function ProfileMenu({ url, name, line, founderId, handle }: { url: string; name: string; line: string; founderId: string; handle: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reporting, setReporting] = useState(false);
  // The phone's own share sheet, where there is one.
  const [canShare, setCanShare] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const text = `${name}, ${line} on Udyaibase`;

  // Touch devices have a good share sheet of their own; a desktop browser's is sparse, so it isn't offered there.
  useEffect(() => { setCanShare(typeof navigator.share === 'function' && window.matchMedia('(pointer: coarse)').matches); }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', outside); document.removeEventListener('keydown', key); };
  }, [open]);

  const nativeShare = async () => {
    setOpen(false);
    try { await navigator.share({ title: name, text, url }); } catch { /* closed without sharing */ }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => { setCopied(false); setOpen(false); }, 1500);
    } catch { /* the address is still in the address bar */ }
  };

  const u = encodeURIComponent(url);
  const t = encodeURIComponent(text);
  const targets = [
    { label: 'WhatsApp', href: `https://wa.me/?text=${t}%20${u}`, icon: <WhatsAppLogo className="h-[18px] w-[18px] text-[#25D366]" /> },
    { label: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, icon: <LinkedInLogo className="h-[18px] w-[18px] text-[#0A66C2]" /> },
    { label: 'X', href: `https://x.com/intent/post?text=${t}&url=${u}`, icon: <XLogo className="h-4 w-4 text-gray-900 dark:text-white" /> },
    { label: 'Email', href: `mailto:?subject=${encodeURIComponent(name)}&body=${t}%0A${u}`, icon: <Mail className="h-[18px] w-[18px] text-gray-600 dark:text-gray-300" aria-hidden /> },
  ];
  const row = 'flex w-full min-h-[44px] items-center gap-3 px-3 text-left text-sm font-medium text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800';
  const heading = 'px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400';
  const slot = 'flex w-5 justify-center';
  const grey = 'h-[18px] w-[18px] text-gray-600 dark:text-gray-300';

  return (
    <div ref={wrap} className="relative">
      <button ref={button} type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open} aria-label={`More options for ${name}’s profile`} title="More options"
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 hover:border-gray-400 dark:hover:border-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800">
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>

      {open && (
        <div role="menu" aria-label={`Options for ${name}’s profile`}
          className="absolute right-0 top-full z-dropdown mt-2 w-60 overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 pb-1 shadow-xl">
          <p className={heading} aria-hidden>Share</p>
          {canShare && (
            <button type="button" role="menuitem" onClick={nativeShare} className={row}>
              <span className={slot}><Share2 className={grey} aria-hidden /></span> Share…
            </button>
          )}
          {targets.map((s) => (
            <a key={s.label} role="menuitem" href={s.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={row}>
              <span className={slot}>{s.icon}</span> {s.label}
            </a>
          ))}
          <button type="button" role="menuitem" onClick={copy} className={row}>
            <span className={slot}>{copied ? <Check className="h-[18px] w-[18px] text-green-600" aria-hidden /> : <Link2 className={grey} aria-hidden />}</span>
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
          </button>

          <div className="mt-1 border-t border-gray-100 dark:border-gray-800 pt-1">
            {/* Anyone can follow it; only the founder gets past the sign-in to their own editor. */}
            <Link role="menuitem" href="/founder/profile?tab=public" onClick={() => setOpen(false)} className={row}>
              <span className={slot}><PencilLine className={grey} aria-hidden /></span> This is me: edit profile
            </Link>
            <button type="button" role="menuitem" onClick={() => { setOpen(false); setReporting(true); }} className={`${row} text-red-700 dark:text-red-400`}>
              <span className={slot}><Flag className="h-[18px] w-[18px]" aria-hidden /></span> Report profile
            </button>
          </div>
        </div>
      )}

      <ReportButton entityType="FOUNDER" entityId={founderId} entityName={name} entitySlug={handle} control={{ open: reporting, onClose: () => setReporting(false) }} />
    </div>
  );
}
