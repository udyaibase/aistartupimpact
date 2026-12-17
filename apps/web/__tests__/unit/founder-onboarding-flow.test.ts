import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { cleanSocialLink, isAllowedAvatarUrl } from '@/lib/security/profile-links';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * Found by walking through founder sign-up on the dev site (16 December 2026): after the access gate a new founder
 * landed on a dashboard with no menu and never saw onboarding, the address they first wanted was dropped, and
 * onboarding saved a "LinkedIn" link that pointed at another site.
 */

describe('a new founder is led through the gate, then onboarding, then where they were going', () => {
  const layout = src('app/founder/layout.tsx');
  const gatePage = src('app/founder/verify/page.tsx');
  const gateScreen = src('app/founder/verify/AccessGateClient.tsx');

  it('the gate remembers the address they wanted', () => {
    expect(layout).toContain("`/founder/verify?returnTo=${encodeURIComponent(wanted)}`");
    expect(gatePage).toContain("const wanted = safeReturnPath((await props.searchParams).returnTo, '');");
    // Only a founder-portal address is kept, and never the gate itself (that would loop).
    expect(gatePage).toContain("wanted.startsWith('/founder/') && !wanted.startsWith('/founder/verify') ? wanted : '/founder/dashboard'");
    expect(gatePage).toContain('if (session.accessProven) redirect(returnTo);');
    expect(gateScreen).toContain("window.location.assign(returnTo || r.redirect || '/founder/dashboard')");
  });

  it('an unfinished profile leads to onboarding from the layout, not only from the middleware', () => {
    // The middleware only sees the founder cookie; someone signed in through the main site has none.
    expect(layout).toContain('if (founderSession.onboardingCompleted === false) {');
    expect(layout).toContain('SELECT "onboardingCompleted" FROM "FounderUser" WHERE id = ${founderSession.userId} LIMIT 1');
    expect(layout).toContain("redirect(`/founder/onboarding?returnTo=${encodeURIComponent(safeReturnPath(here, '/founder/dashboard'))}`);");
    // It no longer shows a bare page (no menu) to someone who has not finished their profile.
    expect(layout).not.toContain('if (founderSession.onboardingCompleted === false) return <>{children}</>;');
  });

  it('cannot loop: the onboarding screen is shown before the check, and the database decides', () => {
    const onboardingAt = layout.indexOf("if (at('/founder/onboarding')) return <>{children}</>;");
    const checkAt = layout.indexOf('if (founderSession.onboardingCompleted === false) {');
    expect(onboardingAt).toBeGreaterThan(0);
    expect(onboardingAt).toBeLessThan(checkAt);
    // A sign-in older than the profile says "not finished"; the redirect happens only if the database agrees.
    expect(layout).toContain('if (profile && profile.onboardingCompleted === false) {');
  });

  it('the gate still comes before everything else', () => {
    expect(layout.indexOf('if (!founderSession.accessProven) {')).toBeLessThan(layout.indexOf("if (at('/founder/onboarding'))"));
  });
});

describe('links and photo saved in onboarding and on the founder profile', () => {
  const action = src('app/founder/onboarding/actions.ts');
  const screen = src('app/founder/onboarding/OnboardingClient.tsx');
  const profile = src('app/api/founder/profile/update/route.ts');

  it('onboarding refuses a link on the wrong site and says so, instead of saving or dropping it', () => {
    expect(action).toContain("const linkedin = cleanSocialLink('linkedin', data.linkedin);");
    expect(action).toContain("if (!linkedin.ok) return { success: false, error: linkedin.error, field: 'linkedin' as const };");
    expect(action).toContain("const twitter = cleanSocialLink('twitter', data.twitter);");
    expect(action).toContain("...opt('linkedin', () => linkedin.value),");
    expect(action).not.toContain('link(data.linkedin)');
    expect(action).toContain('!isPublicWebUrl(full)');
    // The exact address used in the live test.
    expect(cleanSocialLink('linkedin', 'https://evil.example/in/tester').ok).toBe(false);
    expect(cleanSocialLink('twitter', 'javascript:alert(1)').ok).toBe(false);
    expect(cleanSocialLink('linkedin', 'linkedin.com/in/asha')).toEqual({ ok: true, value: 'https://linkedin.com/in/asha' });
  });

  it('the screen checks LinkedIn before saving and shows a link problem at its field', () => {
    expect(screen).toContain("const linkedin = cleanSocialLink('linkedin', form.linkedin);");
    expect(screen).toContain('if (!linkedin.ok) e.linkedin = linkedin.error;');
    expect(screen).toContain("{err('linkedin')}");
  });

  it('onboarding is one screen: the optional background is asked later, and nothing saved earlier is wiped', () => {
    expect(screen).not.toMatch(/Step \{step\} of 2|Skip for now|ob-bio|ob-phone|ob-prev/);
    expect(screen).toContain('onSubmit={(e) => { e.preventDefault(); void finish(); }}');
    // Only the fields on the screen are sent; the save keeps the rest (see the opt() helper in the action).
    const send = screen.slice(screen.indexOf('await completeOnboardingAction({'), screen.indexOf('}).catch('));
    expect(send).not.toMatch(/bio:|phone:|twitter:|website:|previousCompany:/);
    expect(action).toContain("const opt = <T,>(key: keyof typeof data, value: () => T) => (data[key] === undefined ? {} : { [key]: value() });");
  });

  it('the founder profile uses the same link rule', () => {
    expect(profile).toContain("linkedin: social('linkedin'),");
    expect(profile).toContain("twitter: social('twitter'),");
    expect(profile).toContain('!isAllowedAvatarUrl(validated.avatar)');
  });

  it('a photo is one we host or the Google account photo, nothing else', () => {
    expect(action).toContain('data.avatar && isAllowedAvatarUrl(data.avatar)');
    expect(isAllowedAvatarUrl('https://media.udyaibase.com/avatars/a.webp')).toBe(true);
    expect(isAllowedAvatarUrl('https://lh3.googleusercontent.com/a/abc')).toBe(true);
    for (const bad of [
      'https://webhook.site/abc/avatar',
      'https://googleusercontent.com.evil.example/a',
      'https://evil.example/lh3.googleusercontent.com/a',
      'http://lh3.googleusercontent.com/a/abc',
      'javascript:alert(1)',
      '',
      null,
    ]) {
      expect(isAllowedAvatarUrl(bad), String(bad)).toBe(false);
    }
  });
});

describe('an unfinished "add startup" or "add tool" form belongs to one account', () => {
  // Found in the same run: a second person on the same browser saw the first person's half-filled form.
  const startupForm = src('components/founder/StartupForm.tsx');
  const toolForm = src('components/founder/ToolForm.tsx');

  it('the draft is kept under the account id, and never without one', () => {
    expect(startupForm).toContain('(owner ? `draft_founder_new_startup:${owner}` : null)');
    expect(startupForm).toContain('if (!isNew || created || !draftKey) { setDraftLoaded(true); return; }');
    expect(startupForm).toContain("if (!isNew || !draftLoaded || phase !== 'form' || !draftKey) return;");
    expect(toolForm).toContain('(owner ? `draft_founder_new_tool:${owner}` : null)');
    expect(src('app/founder/startups/new/page.tsx')).toContain('draftOwner={session.userId}');
    expect(src('app/founder/tools/new/page.tsx')).toContain('<ToolForm draftOwner={session.userId} />');
  });

  it('the old shared draft is deleted, never read', () => {
    for (const form of [startupForm, toolForm]) {
      expect(form).toContain('localStorage.removeItem(OLD_SHARED_DRAFT_KEY)');
      expect(form).not.toContain('localStorage.getItem(OLD_SHARED_DRAFT_KEY)');
      expect(form).not.toContain('NEW_DRAFT_KEY');
    }
  });
});

describe('the access gate asks for its code in the same six boxes as the rest of the site', () => {
  const gate = src('app/founder/verify/AccessGateClient.tsx');

  it('uses the shared code boxes, lined up with the other fields', () => {
    expect(gate).toContain("import CodeInput from '@/components/ui/CodeInput';");
    expect(gate).toContain('<CodeInput id="gate-code" align="start" autoFocus label="6-digit code"');
    expect(gate).toContain("invalid={error?.field === 'code'}");
    expect(gate).not.toContain('placeholder="000000"');
  });
});

describe('what the founder already gave is not asked for again', () => {
  const onboardingPage = src('app/founder/onboarding/page.tsx');
  const onboarding = src('app/founder/onboarding/OnboardingClient.tsx');
  const newStartupPage = src('app/founder/startups/new/page.tsx');
  const startupForm = src('components/founder/StartupForm.tsx');

  it('onboarding starts its website field with the domain proven at the gate', () => {
    expect(onboardingPage).toContain('accessDomain: true,');
    expect(onboardingPage).toContain('website: profile.website || (accessDomain ? `https://${accessDomain}` : null)');
  });

  it('"Add your startup" opens with the company name and website from onboarding', () => {
    expect(newStartupPage).toContain("name: user?.company || '',");
    expect(newStartupPage).toContain("websiteUrl: user?.website || (user?.accessDomain ? `https://${user.accessDomain}` : ''),");
    expect(newStartupPage).toContain('initialCompany={initialCompany}');
    expect(startupForm).toContain("websiteUrl: startup.websiteUrl || (isNew ? initialCompany?.websiteUrl ?? '' : ''),");
    expect(startupForm).toContain("name: startup.name || (isNew ? initialCompany?.name ?? '' : ''),");
    // An older draft with an empty website must not wipe it.
    expect(startupForm).toContain('websiteUrl: d.formData.websiteUrl || prev.websiteUrl');
  });

  it('the unfinished onboarding form (name, phone) is kept per account', () => {
    expect(onboarding).toContain('const DRAFT_KEY = `founder_onboarding_draft:${user.id}`;');
    expect(onboarding).toContain('localStorage.removeItem(OLD_SHARED_DRAFT_KEY);');
    expect(onboarding).not.toContain('localStorage.getItem(OLD_SHARED_DRAFT_KEY)');
  });
});

describe('"Submit your startup" for someone already signed in to the site', () => {
  it('goes to the founder portal, not back to a sign-up form', () => {
    const page = src('app/(public)/submit-startup/page.tsx');
    const signedIn = page.indexOf("if (store.has('unified_session') || store.has('user-token')) {");
    expect(signedIn).toBeGreaterThan(0);
    expect(signedIn).toBeLessThan(page.indexOf("redirect('/auth/signup?returnTo=/founder/startups/new');"));
  });
});
