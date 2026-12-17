'use client';

import { ADVERTISE_OPEN } from '@/lib/advertise-open';
import { CompanyMark } from '@/components/ui/DefaultMarks';
import Image from 'next/image';
import Link from 'next/link';
import {
  LayoutDashboard, Rocket, Wrench, BarChart3, User, Users,
  Plus, Settings, History, HelpCircle, Briefcase, BadgeCheck, AlertTriangle, CalendarDays, Megaphone, FileText, ArrowRight, MessageSquarePlus
} from 'lucide-react';
import CollapsibleSidebar from '@/components/ui/CollapsibleSidebar';
import SidebarNav, { type NavItem } from '@/components/ui/SidebarNav';
import { useSidebar } from '@/components/ui/SidebarContext';
import type { FounderShell } from '@/lib/founder/portal';

const NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/founder/dashboard', icon: LayoutDashboard, exact: true },
  { type: 'divider', label: 'Listings' },
  { label: 'Startup', href: '/founder/startups', icon: Rocket },
  { label: 'AI Tool', href: '/founder/tools', icon: Wrench },
  { label: 'Content', href: '/founder/content', icon: FileText },
  { label: 'Hiring', href: '/founder/hiring', icon: Briefcase, badge: 'New' },
  { label: 'Events', href: '/founder/events', icon: CalendarDays },
  { type: 'divider', label: 'Insights' },
  { label: 'Analytics', href: '/founder/analytics', icon: BarChart3 },
  { type: 'divider', label: 'Account' },
  { label: 'Team', href: '/founder/team', icon: Users },
  { label: 'Profile', href: '/founder/profile', icon: User },
  { label: 'Settings', href: '/founder/settings', icon: Settings },
  { label: 'Activity log', href: '/founder/activity', icon: History },
  { label: 'Help & support', href: '/founder/support', icon: HelpCircle },
  { label: 'Feedback', href: '/founder/feedback', icon: MessageSquarePlus },
];

export function WorkspaceAvatar({ shell, size = 36 }: { shell: FounderShell; size?: number }) {
  return (
    <span
      className="rounded-[10px] bg-gray-100 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center overflow-hidden shrink-0 font-semibold text-gray-600 dark:text-gray-300"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden
    >
      {shell.logoUrl
        ? <Image src={shell.logoUrl} alt="" width={size} height={size} sizes={`${size}px`} className="w-full h-full object-cover" />
        : <CompanyMark />}
    </span>
  );
}

export function VerificationLine({ shell }: { shell: FounderShell }) {
  if (shell.verified) {
    return (
      <span className="flex items-center gap-1 text-xs text-green-700 dark:text-green-400">
        <BadgeCheck className="w-3.5 h-3.5 shrink-0" aria-hidden /> Verified startup
      </span>
    );
  }
  return (
    <Link href={shell.startupSlug ? '/founder/startups' : '/founder/startups/new'} className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400 hover:underline">
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {shell.startupSlug ? 'Not verified yet' : 'Add your startup'}
    </Link>
  );
}

function WorkspaceCard({ shell }: { shell: FounderShell }) {
  const { collapsed } = useSidebar();
  // The main button is the next useful thing: add the startup first, then post about it. It says where it goes.
  const main = shell.listings.some((l) => l.type === 'startup')
    ? { href: '/founder/content', label: 'Create a post' }
    : { href: '/founder/startups/new', label: 'Add your startup' };
  const home = shell.startupSlug ? `/founder/startups/${shell.startupSlug}` : '/founder/startups';
  if (collapsed) {
    return (
      <div className="flex flex-col items-center gap-2 px-2 pt-3 pb-1">
        <Link href={home} title={shell.workspaceName}><WorkspaceAvatar shell={shell} /></Link>
        <Link href={main.href} aria-label={main.label} title={main.label}
          className="w-10 h-10 rounded-xl bg-brand hover:bg-brand-600 text-white flex items-center justify-center transition-colors">
          <Plus className="w-5 h-5" aria-hidden />
        </Link>
      </div>
    );
  }
  return (
    <div className="px-3 pt-3 pb-1 space-y-3">
      <div className="flex items-center gap-2.5 p-2.5 rounded-[12px] border border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-900/60">
        <WorkspaceAvatar shell={shell} />
        <div className="min-w-0">
          <p className="text-[13px] font-semibold font-jakarta text-gray-900 dark:text-white truncate">{shell.workspaceName}</p>
          <VerificationLine shell={shell} />
        </div>
      </div>
      <Link href={main.href}
        className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-brand hover:bg-brand-600 active:bg-brand-700 text-white rounded-lg font-jakarta font-semibold text-sm transition-colors">
        <Plus className="w-4 h-4" aria-hidden /> {main.label}
      </Link>
    </div>
  );
}

/**
 * The "promote" card: one flat black card in both themes, so it reads as an offer and not as another menu row or a
 * red button. A hairline border, a soft light from the top edge, and one small brand dot; no gradients in the corners.
 * Shared with the phone "More" sheet (size "lg").
 */
const PROMO_BG: React.CSSProperties = {
  backgroundColor: '#0A0A0B',
  backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.07) 0%, rgba(255,255,255,0) 55%)',
};
const PROMO_BG_SMALL = PROMO_BG;

/** Paused for a few days: the card shows "Coming soon" and doesn't link anywhere. Set to true to turn it back on. */
export const PROMOTE_OPEN = ADVERTISE_OPEN;

function PromoteInner({ lg, open }: { lg: boolean; open: boolean }) {
  return (
    <>
      {/* The light along the top edge. Decoration. */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />
      <span className={`flex shrink-0 items-center justify-center rounded-lg bg-white/[0.08] ring-1 ring-inset ring-white/10 ${lg ? 'h-9 w-9' : 'h-8 w-8'}`}>
        <Megaphone className="h-4 w-4" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block truncate font-sora font-semibold leading-tight text-white ${lg ? 'text-[14px]' : 'text-[12.5px]'}`}>{lg ? 'Promote your startup or tool' : 'Promote'}</span>
        <span className={`mt-0.5 block truncate font-jakarta leading-tight text-white/55 ${lg ? 'text-[12.5px]' : 'text-[11px]'}`}>{lg ? 'Homepage, newsletter and featured spots' : 'Featured spots'}</span>
      </span>
      {open ? (
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-white/50 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white" aria-hidden />
      ) : (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-white/70">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden /> Soon
        </span>
      )}
    </>
  );
}

export function PromoteCard({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  const lg = size === 'lg';
  const shape = `group relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-white/10 text-white ${lg ? 'p-3.5' : 'p-2.5'}`;
  if (!PROMOTE_OPEN) {
    return (
      <div aria-disabled="true" style={PROMO_BG} className={`${shape} cursor-default select-none`}>
        <PromoteInner lg={lg} open={false} />
      </div>
    );
  }
  return (
    <Link href="/advertise" style={PROMO_BG} className={`${shape} transition-colors duration-200 hover:border-white/25`}>
      <PromoteInner lg={lg} open />
    </Link>
  );
}

function PromoteIcon() {
  if (!PROMOTE_OPEN) {
    return (
      <span title="Promote your startup or tool: opening soon" aria-label="Promote your startup or tool: opening soon" role="img" style={PROMO_BG_SMALL}
        className="relative w-10 h-10 overflow-hidden rounded-xl border border-white/10 flex items-center justify-center opacity-70 cursor-default">
        <Megaphone className="relative w-[18px] h-[18px] text-white" aria-hidden />
      </span>
    );
  }
  return (
    <Link href="/advertise" title="Promote your startup or tool" aria-label="Promote your startup or tool" style={PROMO_BG_SMALL}
      className="relative w-10 h-10 overflow-hidden rounded-xl border border-white/10 flex items-center justify-center hover:border-white/25 transition-colors">
      <Megaphone className="relative w-[18px] h-[18px] text-white" aria-hidden />
    </Link>
  );
}

export default function FounderSidebar({ shell }: { shell: FounderShell }) {
  return (
    <CollapsibleSidebar logoHref="/founder/dashboard" bottomSlot={<PromoteCard />} collapsedBottomSlot={<PromoteIcon />}>
      <WorkspaceCard shell={shell} />
      <SidebarNav items={NAV_ITEMS} />
    </CollapsibleSidebar>
  );
}
