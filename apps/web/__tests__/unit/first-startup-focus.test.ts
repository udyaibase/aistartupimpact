import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));

import { firstStartupRule } from '@/lib/founder/first-startup';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * A founder's first startup is added on a screen of its own (no side menu or header), straight after onboarding,
 * and the full portal appears once it is submitted (16 December 2026).
 */
describe('which founders get the focused "add startup" screen', () => {
  it('a founder with no startup, and the same founder on the screen right after submitting it', () => {
    expect(firstStartupRule([])).toBe(true);
    expect(firstStartupRule([], 'anything')).toBe(true);
    expect(firstStartupRule(['s1'], 's1')).toBe(true);
  });

  it('not a founder who already has a listing', () => {
    expect(firstStartupRule(['s1'])).toBe(false);
    expect(firstStartupRule(['s1'], null)).toBe(false);
    expect(firstStartupRule(['s1'], 'someone-elses')).toBe(false);
    expect(firstStartupRule(['s1', 's2'], 's1')).toBe(false);
  });
});

describe('how the focused screen is put together', () => {
  const layout = src('app/founder/layout.tsx');
  const page = src('app/founder/startups/new/page.tsx');
  const shell = src('components/founder/FocusShell.tsx');
  const form = src('components/founder/StartupForm.tsx');

  it('the layout decides it for the first paint, only on the add-startup address', () => {
    expect(layout).toContain("if (at('/founder/startups/new')) {");
    expect(layout).toContain('focusFirstStartup = await isFirstStartupFlow(founderSession.userId, createdId).catch(() => false);');
    expect(layout).toContain('<FocusProvider initialFocus={focusFirstStartup}>');
  });

  it('the side menu, header, phone menu and reminders are all put away', () => {
    for (const part of ['<FounderSidebar shell={shell} />', '<HideInFocus><FounderHeader session={session} shell={shell} /></HideInFocus>', '<HideInFocus><FounderMobileNav shell={shell} /></HideInFocus>', '<HideInFocus><CompanyEmailBanner', '<HideInFocus><DNSVerificationModal']) {
      expect(layout, part).toContain(part);
    }
    // Before the gate and onboarding checks nothing changes: focus mode is set up after them.
    expect(layout.indexOf('if (!founderSession.accessProven) {')).toBeLessThan(layout.indexOf('let focusFirstStartup = false;'));
  });

  it('the page keeps it right on in-app moves and the chrome returns when the page is left', () => {
    expect(page).toContain('const focus = await isFirstStartupFlow(session.userId, createdId).catch(() => false);');
    expect(page.split('<FocusMode />').length - 1).toBe(2);
    expect(shell).toContain('return () => setFocus(false);');
  });

  it('there is always a way out that keeps the work, and help', () => {
    expect(page).toContain('<FocusFooter exitLabel="Save and exit"');
    // The form saves itself for this account, so leaving loses nothing.
    expect(form).toContain('localStorage.setItem(draftKey,');
  });

  it('after success the founder goes to the dashboard with a full page load, so the whole portal is drawn fresh', () => {
    expect(form).toContain("if (focused) window.location.assign('/founder/dashboard'); else router.push('/founder/startups');");
    expect(form).toContain("{focused ? 'Go to your dashboard' : 'Go to My startups'}");
  });
});

describe('nothing sits above the task on the founder setup screens', () => {
  it('no logo, name or links on top: the way out and help are one quiet line under the form', () => {
    const footer = src('components/founder/FocusFooter.tsx');
    expect(footer).toContain('href="/founder/dashboard"');
    expect(footer).toContain('href="/founder/support"');
    expect(footer).not.toMatch(/Image|logo|<button|<header/);
    const page = src('app/founder/startups/new/page.tsx');
    expect(page).toContain('<FocusFooter exitLabel="Save and exit" note="Your progress is saved on this device." />');
    expect(page.indexOf('<FocusFooter exitLabel="Save and exit"')).toBeGreaterThan(page.indexOf('<StartupForm initialFounder='));
    for (const file of ['app/founder/startups/new/page.tsx', 'app/founder/verify/AccessGateClient.tsx', 'app/founder/onboarding/OnboardingClient.tsx']) {
      expect(src(file), file).not.toContain('FocusHeader');
    }
  });
});

/**
 * Between the focused screens (company check, welcome, add startup, co-founder link) the portal's outline of
 * dashboard cards used to flash (16 December 2026). Those screens now load quietly.
 */
describe('no dashboard skeleton between the onboarding screens', () => {
  const at = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

  it('each focused screen has its own quiet loading state', () => {
    for (const d of ['verify', 'onboarding', 'startups/new', 'cofounder']) {
      expect(at(`app/founder/${d}/loading.tsx`), d).toContain("from '@/components/ui/QuietLoading'");
    }
    // The rest of the portal keeps its outline, which sits next to the side menu.
    expect(at('app/founder/loading.tsx')).toContain('PortalLoading');
  });

  it('shows nothing for the first half second, then one small spinner, and no card outline', () => {
    const quiet = at('components/ui/QuietLoading.tsx');
    expect(quiet).toContain('opacity-0');
    expect(quiet).toContain('quiet-in_.2s_ease_.5s_forwards');
    expect(quiet).not.toContain('animate-pulse');
  });
});
