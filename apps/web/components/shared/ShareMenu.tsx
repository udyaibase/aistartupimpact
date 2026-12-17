'use client';

import { useState, useEffect } from 'react';
import { Share2, Check, Link2, Linkedin, Mail } from 'lucide-react';

interface ShareMenuProps {
  url: string;
  title: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  variant?: 'icon' | 'button';
  buttonLabel?: string;
  /** Button variant only: replaces the default look, so the button can match the ones beside it. */
  buttonClassName?: string;
  className?: string;
  /** Icon variant only: 'lg' is the 44px icon button used beside the save and website buttons on profile pages. */
  size?: 'md' | 'lg';
  /** With size 'lg': a round 40px button, to sit beside round link icons (startup page header). */
  round?: boolean;
  entityType?: string;
  entityId?: string;
}

function buildUtmUrl(base: string, source: string, medium: string, campaign: string): string {
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}utm_source=${encodeURIComponent(source)}&utm_medium=${encodeURIComponent(medium)}&utm_campaign=${encodeURIComponent(campaign)}`;
}

export default function ShareMenu({
  url,
  title,
  utmSource = 'udyaibase',
  utmMedium = 'social',
  utmCampaign = 'share',
  variant = 'icon',
  buttonLabel = 'Share',
  buttonClassName,
  className = '',
  size = 'md',
  round = false,
  entityType,
  entityId,
}: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  // Escape closes the menu, like every other menu and sheet on the site.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const [copied, setCopied] = useState(false);

  const twitterUrl = buildUtmUrl(url, utmSource, 'twitter', utmCampaign);
  const linkedinUrl = buildUtmUrl(url, utmSource, 'linkedin', utmCampaign);
  const emailUrl = buildUtmUrl(url, utmSource, 'email', utmCampaign);
  const copyUrl = buildUtmUrl(url, utmSource, 'link', utmCampaign);
  const whatsappUrl = buildUtmUrl(url, utmSource, 'whatsapp', utmCampaign);

  const trackShare = (medium: string) => {
    if (entityType && entityId) {
      fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entityType, entityId, eventType: 'SHARE', utmMedium: medium }),
        keepalive: true,
      }).catch(() => {});
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyUrl);
      setCopied(true);
      trackShare('link');
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  const handleClick = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: copyUrl });
        trackShare('native');
        return;
      } catch {}
    }
    setOpen(!open);
  };

  return (
    <div className={`relative ${className}`}>
      {variant === 'icon' ? (
        <button
          onClick={handleClick}
          className={size === 'lg'
            ? (round ? 'btn-icon w-10 h-10 !rounded-full' : 'btn-icon w-11 h-11')
            : 'p-2 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-400 hover:text-brand hover:border-brand/30 transition-colors'}
          title="Share"
          aria-label="Share"
        >
          <Share2 className={size === 'lg' ? 'w-5 h-5' : 'w-4 h-4'} />
        </button>
      ) : (
        <button
          onClick={handleClick}
          className={buttonClassName ?? "w-full flex items-center justify-center gap-2 py-2 min-h-11 md:min-h-0 border border-gray-200 dark:border-gray-700 rounded-xl text-xs font-jakarta text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"}
        >
          {copied ? (
            <><Check className="w-3.5 h-3.5 text-green-500" />Copied!</>
          ) : (
            <><Share2 className="w-3.5 h-3.5" />{buttonLabel}</>
          )}
        </button>
      )}

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute bottom-full right-0 mb-2 w-56 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl shadow-lg z-50 p-2">
            <button
              onClick={handleCopy}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Link2 className="w-3.5 h-3.5" />}
              {copied ? 'Link copied!' : 'Copy link'}
            </button>
            <a
              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(twitterUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackShare('twitter')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              Share on X
            </a>
            <a
              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(linkedinUrl)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackShare('linkedin')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              <Linkedin className="w-3.5 h-3.5" />
              Share on LinkedIn
            </a>
            <a
              href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${title} ${whatsappUrl}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => trackShare('whatsapp')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
              Share on WhatsApp
            </a>
            <a
              href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`Check this out: ${emailUrl}`)}`}
              onClick={() => trackShare('email')}
              className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-jakarta text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 rounded-lg transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              Share via Email
            </a>
          </div>
        </>
      )}
    </div>
  );
}
