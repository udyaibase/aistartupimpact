'use client';

import { PersonMark } from '@/components/ui/DefaultMarks';
import { useState, useEffect, useRef } from 'react';
// Pages are loaded ahead only when someone points at, touches or tabs to a link, not for every link on screen:
// on a phone that was dozens of background downloads on each page view.
import Link from '@/components/IntentLink';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { X, Menu, Moon, Sun, Monitor, Home, Newspaper, BookOpen, Wrench, Flag, Building2, TrendingUp, Briefcase, CalendarDays, Mail, Info, ChevronRight, Rocket, LogOut, User, Bookmark, LayoutDashboard, LayoutGrid, PenLine } from 'lucide-react';
import { CookieSettingsLink } from '@/components/CookieConsent';
import { DPIIT_CERTIFICATE_URL } from '@/components/layout/Footer';
import BottomSheet from '@/components/ui/BottomSheet';
import { useTheme } from '@/components/ThemeProvider';
import { useUser } from '@/components/UserProvider';
import SignInModal from '@/components/auth/SignInModal';
import ProfileDropdown from '@/components/ProfileDropdown';
import Logo from '@/components/Logo';
import NavMenus from './NavMenus';

const mobileNav = [
  { label: 'Home', href: '/', icon: Home },
  { label: 'Stories', href: '/stories', icon: BookOpen },
  { label: 'Tools', href: '/tools', icon: Wrench },
  { label: 'Startups', href: '/startups', icon: Building2 },
];

/** Behind "More" at the right end of the phone tab bar. */
const mobileMoreNav = [
  { label: 'AI Jobs', href: '/jobs', icon: Briefcase, hint: 'Roles at AI startups' },
  { label: 'AI Events', href: '/events', icon: CalendarDays, hint: 'Meetups, conferences and hackathons' },
  { label: 'AI News', href: '/news', icon: Newspaper, hint: 'What happened in Indian AI' },
  { label: 'India AI', href: '/india-ai', icon: Flag, hint: 'Cities, policy and the ecosystem' },
  { label: 'Opinions', href: '/opinions', icon: PenLine, hint: 'Views from founders and investors' },
  { label: 'Funding', href: '/funding', icon: TrendingUp, hint: 'Latest funding rounds' },
];

/**
 * The top-right menu on phones and tablets: only the main actions. The pages are in the bottom bar and its More
 * sheet; everything else (partner sign-ins, support, the other policies) is in the website footer.
 */
const mobileMenuGroups: { title: string; links: { label: string; href: string; icon: typeof Home }[] }[] = [
  {
    title: 'Get listed',
    links: [
      { label: 'Submit your startup', href: '/submit-startup', icon: Rocket },
      { label: 'Submit an AI tool', href: '/submit-tool', icon: Wrench },
      { label: 'Post a job', href: '/employer/signup', icon: Briefcase },
      { label: 'Host an event', href: '/organizer/signup', icon: CalendarDays },
    ],
  },
  {
    title: 'Udyaibase',
    links: [
      { label: 'Newsletter', href: '/newsletter', icon: Mail },
      { label: 'About us', href: '/about', icon: Info },
      { label: 'Careers', href: '/careers', icon: Briefcase },
      { label: 'Contact', href: '/contact', icon: Mail },
    ],
  },
];

/** Kept one tap away on every page: the privacy notice (which holds the grievance officer), terms and cookies. */
const mobileMenuLegal = [
  { label: 'Privacy', href: '/privacy' },
  { label: 'Terms', href: '/terms' },
  { label: 'Cookie policy', href: '/cookie-policy' },
];

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [tabBarHidden, setTabBarHidden] = useState(false);
  const [signInModalOpen, setSignInModalOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const { user, loading, likelySignedIn, refreshSession } = useUser();
  // Pages are cached for everyone, so sign-in state is only known in the browser: until the session
  // loads, trust this browser's last known state; before even that is read, show neither.
  const showProfile = user || (loading && likelySignedIn === true);
  const showSignIn = !user && (!loading || likelySignedIn === false);

  const pathname = usePathname();
  const router = useRouter();
  const { theme, mode, setMode } = useTheme();
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const themeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [themeMenuOpen]);

  const handleLogout = async () => {
    try {
      import('@/lib/events/offline-checkin-store').then((m) => m.clearOfflineRosters()).catch(() => {}); // attendee lists saved for offline check-in
      await Promise.allSettled([
        fetch('/api/user/auth/logout', { method: 'POST' }),
        fetch('/api/auth/logout', { method: 'POST' }),
      ]);
      window.location.href = '/';
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 8);
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
  }, []);

  // Phones and tablets: the bottom tab bar slides away while scrolling down and comes back on scroll up, near the
  // top, or at the end of the page. A direction needs a deliberate 24px before it counts, so jitter can't flicker it.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 1024px)');
    let prevY = window.scrollY;
    let dir = 0;
    let travelled = 0;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const y = window.scrollY;
        const step = y - prevY;
        prevY = y;
        const nearTop = y < 120;
        const nearEnd = y + window.innerHeight >= document.documentElement.scrollHeight - 80;
        if (wide.matches || nearTop || nearEnd) { setTabBarHidden(false); dir = 0; travelled = 0; return; }
        if (step === 0) return;
        const d = step > 0 ? 1 : -1;
        if (d !== dir) { dir = d; travelled = 0; }
        travelled += Math.abs(step);
        if (travelled >= 24) setTabBarHidden(dir > 0);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  const hideTabBar = tabBarHidden && !mobileOpen && !moreOpen;
  const moreActive = mobileMoreNav.some((item) => pathname?.startsWith(item.href));

  // Things that sit just above the tab bar follow it down (see --bottom-nav-h in globals.css).
  useEffect(() => {
    document.documentElement.style.setProperty('--bottom-nav-h', hideTabBar ? '0px' : 'calc(4rem + env(safe-area-inset-bottom))');
  }, [hideTabBar]);
  useEffect(() => { setTabBarHidden(false); }, [pathname]);

  // Close menus on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Lock body scroll when mobile menu open
  // Escape closes the phone menu, as it closes every other sheet on the site (keyboard users, tablets with keyboards).
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen]);

  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [mobileOpen]);

  return (
    <>
      
      {/* Sign In Modal */}
      <SignInModal isOpen={signInModalOpen} onClose={() => { setSignInModalOpen(false); refreshSession(); }} />

      {/* ─── Fixed Header ──────────────────────────────
          At the top of a page it is a normal full-width header. Once the page is scrolled it becomes a rounded
          bar that floats a little below the notice bar, with the page showing around it.
          Nothing is painted behind the floating bar: a pale fade there showed as a straight light stripe between
          the dark notice bar and the rounded bar. */}
      <header
        className={`fixed top-[44px] left-0 right-0 z-sticky pt-[env(safe-area-inset-top)] transition-colors duration-300 ${scrolled
          ? 'border-b border-transparent bg-transparent'
          : 'border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-950'
          }`}
      >
        {/* At the top of a page the header is 56px tall on phones and 64px above (the page's top spacing in
            app/(public)/layout.tsx matches: 44px notice bar + this). Once scrolled, the strip grows to 64px / 76px to
            give the floating bar room; it floats over the page, so nothing moves. */}
        <div className={`max-w-[1400px] mx-auto px-3 sm:px-5 flex items-center transition-[height] duration-300 motion-reduce:transition-none ${scrolled ? 'h-[64px] sm:h-[76px]' : 'h-[56px] sm:h-[64px]'}`}>
          <div className={`relative flex w-full items-center justify-between h-[52px] sm:h-[60px] rounded-full border transition-[box-shadow,background-color,border-color,padding,transform] duration-300 motion-reduce:transition-none ${scrolled
            ? 'translate-y-1 pl-5 pr-1.5 sm:pl-9 sm:pr-2 border-gray-200/80 bg-white/85 backdrop-blur-xl dark:border-gray-700/70 dark:bg-gray-900/80 shadow-[0_10px_30px_rgba(11,15,25,0.10)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)]'
            : 'pl-1 pr-0 sm:pl-3 sm:pr-0 border-transparent bg-transparent'}`}>
            {/* Logo */}
            <Link href="/" className="flex items-center shrink-0 -my-2 [&_img]:!h-[52px] sm:[&_img]:!h-[64px] [&_img]:w-auto">
              <Logo height={64} priority />
            </Link>

            {/* Desktop menus (lg and up). Phones and tablets use the bottom bar and the side menu. */}
            <NavMenus pathname={pathname} />

            {/* Right Actions */}
            <div className="flex items-center gap-0.5 sm:gap-1.5">
              {/* Theme Toggle */}
              <div className="relative" ref={themeMenuRef}>
                <button
                  onClick={() => setThemeMenuOpen((v) => !v)}
                  className="grid place-items-center w-11 h-11 rounded-full text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                  aria-label="Toggle theme"
                  aria-expanded={themeMenuOpen}
                >
                  {mode === 'dark' ? <Moon className="w-[18px] h-[18px]" /> : mode === 'light' ? <Sun className="w-[18px] h-[18px]" /> : <Monitor className="w-[18px] h-[18px]" />}
                </button>
                {themeMenuOpen && (
                  <div className="absolute right-0 top-full mt-3 z-overlay w-36 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl shadow-[0_16px_40px_rgba(11,15,25,0.12)] overflow-hidden font-jakarta text-sm p-1">
                    {([
                      { value: 'light' as const, label: 'Light', icon: Sun },
                      { value: 'dark' as const, label: 'Dark', icon: Moon },
                      { value: 'system' as const, label: 'System', icon: Monitor },
                    ]).map((opt) => (
                      <button
                        key={opt.value}
                        onClick={() => { setMode(opt.value); setThemeMenuOpen(false); }}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors ${mode === opt.value ? 'text-brand font-semibold' : 'text-gray-700 dark:text-gray-300'}`}
                      >
                        <opt.icon className="w-4 h-4" />
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* User Profile or Sign In: decided in the browser (see showProfile above) */}
              {showProfile ? (
                <div className="hidden md:block mx-1">
                  {user ? (
                    <ProfileDropdown user={user} onLogout={handleLogout} />
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 animate-pulse" />
                  )}
                </div>
              ) : showSignIn ? (
                <button
                  onClick={() => setSignInModalOpen(true)}
                  className="hidden md:inline-flex items-center justify-center h-11 px-4 whitespace-nowrap rounded-full font-jakarta font-semibold text-sm text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  Sign in
                </button>
              ) : null}

              {/* Subscribe: the one filled button in the bar. Hidden on small phones, where the side menu has it. */}
              <Link href="/newsletter" className="hidden sm:inline-flex items-center justify-center h-11 px-5 ml-1 whitespace-nowrap rounded-full bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 font-jakarta font-semibold text-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-900">
                Subscribe
              </Link>

              {/* Mobile hamburger — visible below lg */}
              <button
                onClick={() => setMobileOpen(true)}
                className="grid place-items-center w-11 h-11 rounded-full text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors lg:hidden"
                aria-label="Menu"
              >
                <Menu className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ─── Mobile Side Drawer ─────────────────── */}
      <div
        className={`fixed inset-0 z-overlay lg:hidden transition-opacity duration-300 ${mobileOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setMobileOpen(false)}
      >
        <div className="absolute inset-0 bg-black/40" />
      </div>
      <aside
        className={`fixed top-0 right-0 bottom-0 z-overlay w-[78%] max-w-[320px] bg-white dark:bg-gray-950 lg:hidden transform transition-transform duration-300 ease-out ${mobileOpen ? 'translate-x-0' : 'translate-x-full'}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between px-4 h-14 border-b border-gray-100 dark:border-gray-800 shrink-0">
            {showProfile && user ? (
              <Link href="/profile" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center overflow-hidden shrink-0">
                  {user.avatar ? (
                    <Image src={user.avatar} referrerPolicy="no-referrer" alt={user.name || 'User'} className="w-full h-full object-cover" width={32} height={32} sizes="32px" />
                  ) : (
                    <span className="text-xs font-bold text-gray-600 dark:text-gray-300"><PersonMark /></span>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-[13px] text-gray-900 dark:text-white truncate leading-tight">{user.name}</p>
                  <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate leading-tight">{user.email}</p>
                </div>
              </Link>
            ) : (
              <span className="font-sora font-bold text-sm text-gray-900 dark:text-white">Menu</span>
            )}
            <button
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              <X className="w-4 h-4 text-gray-500 dark:text-gray-400" />
            </button>
          </div>

          {/* Scrollable content */}
          <nav className="flex-1 overflow-y-auto overscroll-contain py-2">
            {/* Signed in: their own things first (applications, saved, events), then the site. */}
            {showProfile && user && (
              <>
                <div className="px-2">
                  <p className="px-3 py-1.5 text-[10px] font-jakarta font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">Account</p>
                  <Link href="/profile" onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                    <User className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                    Profile
                  </Link>
                  <Link href="/profile?tab=saved" onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                    <Bookmark className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                    Saved
                  </Link>
                  <Link href="/my-applications" onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                    <Briefcase className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                    My Applications
                  </Link>
                  <Link href="/events/my-events" onClick={() => setMobileOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                    <CalendarDays className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                    My Events
                  </Link>
                  {user.founderId && (
                    <Link href="/founder/dashboard" onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                      <LayoutDashboard className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                      Founder Dashboard
                    </Link>
                  )}
                  {user.organizerId && (
                    <Link href="/organizer" onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                      <LayoutDashboard className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                      Organizer Dashboard
                    </Link>
                  )}
                  {user.hasEmployer && (
                    <Link href="/employer" onClick={() => setMobileOpen(false)}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-600 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors">
                      <Briefcase className="w-[18px] h-[18px] shrink-0 text-gray-400 dark:text-gray-500" />
                      Hiring portal
                    </Link>
                  )}
                </div>
                <div className="my-2 mx-4 border-t border-gray-100 dark:border-gray-800" />
              </>
            )}
            {/* The pages themselves are in the bottom bar; this menu holds the rest. */}
            {mobileMenuGroups.map((group, gi) => (
              <div key={group.title} className={gi > 0 ? 'mt-1 px-2' : 'px-2'}>
                <p className="px-3 py-1.5 text-[10px] font-jakarta font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider">{group.title}</p>
                {group.links.map((item) => {
                  const isActive = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium transition-colors ${isActive
                        ? 'bg-brand/8 text-brand'
                        : 'text-gray-700 dark:text-gray-300 active:bg-gray-100 dark:active:bg-gray-800'
                      }`}
                    >
                      <item.icon className={`w-[18px] h-[18px] shrink-0 ${isActive ? 'text-brand' : 'text-gray-400 dark:text-gray-500'}`} aria-hidden />
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            ))}

            {/* Privacy, terms and cookie settings stay one tap from every page. */}
            <div className="mt-2 mx-4 border-t border-gray-100 dark:border-gray-800 pt-2 pb-2">
              <ul className="flex flex-wrap gap-x-3 text-xs text-gray-500 dark:text-gray-400 font-jakarta">
                {mobileMenuLegal.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} onClick={() => setMobileOpen(false)} className="inline-flex min-h-[36px] items-center hover:text-brand">
                      {link.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <CookieSettingsLink className="inline-flex min-h-[36px] items-center hover:text-brand" />
                </li>
              </ul>
              {/* Government recognition: DPIIT links to its certificate; MSME has no public certificate URL yet. */}
              <div className="mt-2 flex flex-wrap gap-2">
                <a href={DPIIT_CERTIFICATE_URL} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-md border border-gray-200 dark:border-gray-800 px-2.5 py-1.5 hover:border-gray-300 dark:hover:border-gray-700">
                  <span className="h-2 w-2 rounded-full bg-gradient-to-br from-[#FF9933] via-white to-[#138808] ring-1 ring-gray-200 dark:ring-gray-700" aria-hidden />
                  <span className="flex flex-col leading-tight">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-800 dark:text-gray-200">DPIIT Recognised</span>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400">Startup India</span>
                  </span>
                </a>
                <div className="inline-flex items-center gap-2 rounded-md border border-gray-200 dark:border-gray-800 px-2.5 py-1.5">
                  <span className="h-2 w-2 rounded-full bg-gradient-to-br from-blue-500 to-sky-400" aria-hidden />
                  <span className="flex flex-col leading-tight">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-800 dark:text-gray-200">MSME Registered</span>
                    <span className="text-[10px] text-gray-500 dark:text-gray-400">Udyam</span>
                  </span>
                </div>
              </div>
            </div>
          </nav>

          {/* Footer actions — pinned at bottom */}
          <div className="shrink-0 border-t border-gray-100 dark:border-gray-800 px-3 py-3 space-y-2">
            {showProfile && user ? (
              <button
                onClick={() => { handleLogout(); setMobileOpen(false); }}
                className="flex items-center gap-2.5 w-full px-3 py-2.5 rounded-lg text-[13px] font-jakarta font-medium text-gray-500 dark:text-gray-400 active:bg-gray-100 dark:active:bg-gray-800 transition-colors"
              >
                <LogOut className="w-[18px] h-[18px]" />
                Sign out
              </button>
            ) : showSignIn ? (
              <button
                onClick={() => { setMobileOpen(false); setSignInModalOpen(true); }}
                className="flex items-center justify-center w-full py-2.5 rounded-lg bg-gray-900 dark:bg-white text-white dark:text-gray-900 font-bold text-[13px] font-jakarta active:scale-[0.98] transition-transform"
              >
                Sign In
              </button>
            ) : null}
          </div>
        </div>
      </aside>

      {/* ─── Mobile Bottom Tab Bar ──────────────────── */}
      <nav
        aria-hidden={hideTabBar || undefined}
        inert={hideTabBar || undefined}
        style={{ transform: hideTabBar ? 'translate3d(0, 100%, 0)' : 'translate3d(0, 0, 0)', transition: 'transform 300ms cubic-bezier(0.4, 0, 0.2, 1)' }}
        className="fixed bottom-0 left-0 right-0 z-sticky bg-white/95 dark:bg-gray-950/95 backdrop-blur-md border-t border-gray-100 dark:border-gray-800 lg:hidden pb-[env(safe-area-inset-bottom)] will-change-transform motion-reduce:!transition-none">
        <div className="flex items-stretch justify-around h-16">
          {mobileNav.map((item) => {
            const isActive = item.href === '/' ? pathname === '/' : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-1 px-4 min-w-[60px] min-h-[44px] active:scale-90 transition-transform ${isActive
                  ? 'text-brand'
                  : 'text-gray-400 dark:text-gray-500'
                }`}
              >
                {isActive && (
                  <span className="absolute top-0 left-0 right-0 h-[4px] bg-brand rounded-b-sm" />
                )}
                <item.icon className={`w-5 h-5 ${isActive ? 'stroke-[2.5]' : ''}`} />
                <span className="text-xs font-semibold font-jakarta">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={`relative flex flex-col items-center justify-center gap-1 px-4 min-w-[60px] min-h-[44px] active:scale-90 transition-transform ${moreActive || moreOpen
              ? 'text-brand'
              : 'text-gray-400 dark:text-gray-500'
            }`}
          >
            {moreActive && (
              <span className="absolute top-0 left-0 right-0 h-[4px] bg-brand rounded-b-sm" />
            )}
            <LayoutGrid className={`w-5 h-5 ${moreActive ? 'stroke-[2.5]' : ''}`} aria-hidden />
            <span className="text-xs font-semibold font-jakarta">More</span>
          </button>
        </div>
      </nav>

      <BottomSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="divide-y divide-gray-100 dark:divide-gray-800">
          {mobileMoreNav.map((item) => {
            const isActive = pathname?.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className="flex min-h-[56px] items-center gap-3 py-2.5"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${isActive ? 'bg-brand/10 text-brand' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300'}`}>
                    <item.icon className="h-5 w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[15px] font-semibold font-jakarta ${isActive ? 'text-brand' : 'text-navy dark:text-white'}`}>{item.label}</span>
                    <span className="block truncate text-xs text-gray-500 dark:text-gray-400 font-jakarta">{item.hint}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-gray-300 dark:text-gray-600" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </>
  );
}
