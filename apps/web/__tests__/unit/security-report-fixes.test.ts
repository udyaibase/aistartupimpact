import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { cleanSocialLink, isOwnMediaUrl } from '@/lib/security/profile-links';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * Fixes made after an outside security report (December 2026): two-step sign-in could be set up with only a
 * signed-in browser, profile links and pictures were stored unchecked, and the link preview had a loose limit.
 */

describe('profile social links', () => {
  it('keeps a proper link on the right site, tidied to https', () => {
    expect(cleanSocialLink('linkedin', 'https://www.linkedin.com/in/asha')).toEqual({ ok: true, value: 'https://www.linkedin.com/in/asha' });
    expect(cleanSocialLink('linkedin', 'in.linkedin.com/in/asha')).toEqual({ ok: true, value: 'https://in.linkedin.com/in/asha' });
    expect(cleanSocialLink('twitter', 'http://twitter.com/asha')).toEqual({ ok: true, value: 'https://twitter.com/asha' });
    expect(cleanSocialLink('twitter', 'https://x.com/asha')).toEqual({ ok: true, value: 'https://x.com/asha' });
    expect(cleanSocialLink('facebook', 'https://fb.com/asha')).toEqual({ ok: true, value: 'https://fb.com/asha' });
    expect(cleanSocialLink('github', 'https://github.com/asha#readme')).toEqual({ ok: true, value: 'https://github.com/asha' });
  });

  it('turns a bare user name into the full address', () => {
    expect(cleanSocialLink('twitter', '@asha')).toEqual({ ok: true, value: 'https://x.com/asha' });
    expect(cleanSocialLink('github', 'asha-dev')).toEqual({ ok: true, value: 'https://github.com/asha-dev' });
    expect(cleanSocialLink('linkedin', 'asha.rao')).toEqual({ ok: true, value: 'https://www.linkedin.com/in/asha.rao' });
  });

  it('stores nothing for an empty field', () => {
    for (const empty of ['', '   ', null, undefined]) expect(cleanSocialLink('github', empty)).toEqual({ ok: true, value: null });
  });

  it('refuses a link on another site, whatever field it is put in', () => {
    for (const bad of [
      'https://webhook.site/abc/stored-ssrf-twitter',
      'https://twitter.com.evil.example/asha',
      'https://evil.example/twitter.com/asha',
      'https://nottwitter.com/asha',
      'https://linkedin.com/in/asha', // a real site, but not the one this field is for
    ]) {
      expect(cleanSocialLink('twitter', bad).ok, bad).toBe(false);
    }
  });

  it('refuses internal addresses, other schemes, ports and sign-in details', () => {
    for (const bad of [
      'http://169.254.169.254/latest/meta-data/',
      'http://localhost:3000/admin',
      'http://10.0.0.1:8080/api/health',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://github.com/asha',
      'https://github.com:8443/asha',
      'https://user:pass@github.com/asha',
      'https://github.com/', // the site itself, not a person's page
      'x'.repeat(201),
      42,
      { url: 'https://github.com/asha' },
    ]) {
      expect(cleanSocialLink('github', bad).ok, String(bad)).toBe(false);
    }
  });
});

describe('profile picture', () => {
  it('accepts only a picture on our own storage', () => {
    expect(isOwnMediaUrl('https://media.udyaibase.com/avatars/a.webp')).toBe(true);
    for (const bad of [
      'https://webhook.site/abc/stored-ssrf-avatar',
      'http://media.udyaibase.com/avatars/a.webp',
      'https://media.udyaibase.com.evil.example/a.webp',
      'https://evil.example/media.udyaibase.com/a.webp',
      'https://media.udyaibase.com:8443/a.webp',
      'javascript:alert(1)',
      '',
      null,
      undefined,
    ]) {
      expect(isOwnMediaUrl(bad), String(bad)).toBe(false);
    }
  });

  it('the profile endpoint checks links and the picture, and keeps fields that were not sent', () => {
    const route = src('app/api/user/profile/route.ts');
    expect(route).toContain('cleanSocialLink(field, body[field])');
    expect(route).toContain('!isOwnMediaUrl(avatar)');
    // Saving only a new picture used to blank the bio and every link.
    expect(route).toContain('twitter = CASE WHEN ${sent.twitter} THEN ${links.twitter} ELSE twitter END');
    expect(route).toContain('bio = CASE WHEN ${bio !== undefined} THEN ${bio ?? null} ELSE bio END');
    expect(route).not.toContain('twitter = ${twitter !== undefined ? twitter : null}');
  });
});

describe('two-step sign-in setup', () => {
  const lib = src('lib/auth/account-two-factor.ts');
  const generate = lib.slice(lib.indexOf("if (body.action === 'generate')"), lib.indexOf("if (body.action === 'verify')"));

  it('hands out the secret only after the password or an emailed code is proven', () => {
    const secretAt = generate.indexOf('generateTOTPSecret(address)');
    expect(secretAt).toBeGreaterThan(0);
    for (const check of ['confirmAccountPassword(address, body.password)', 'verifyOTP(String(body.otpToken), String(body.code), address, SETUP_ACTION)']) {
      const at = generate.indexOf(check);
      expect(at, check).toBeGreaterThan(0);
      expect(at, `${check} must come before the secret is made`).toBeLessThan(secretAt);
    }
    // With no proof at all, it stops and says which kind is needed.
    expect(generate).toContain("if (!gaveProof) return refuse(");
  });

  it('counts guesses per account and limits emailed codes', () => {
    expect(generate).toContain('checkRateLimit(twoFactorRateLimit, `2fa-setup:${address}`)');
    expect(lib).toContain('checkRateLimit(emailCodeRateLimit, `2fa-setup-code:${address}`)');
  });

  it('an emailed code is only for accounts with no password, and is tied to this one action', () => {
    expect(lib).toContain("if (await accountHasPassword(address)) return refuse('Confirm with your password instead.', 400, { needs: 'password' });");
    expect(lib).toContain("generateOTP(address, SETUP_ACTION)");
  });

  it('tells the owner by email when it is turned on, and will not turn on twice', () => {
    const verify = lib.slice(lib.indexOf("if (body.action === 'verify')"));
    expect(verify).toContain("if (row.enabled) return refuse('Two-factor sign-in is already on.', 400);");
    expect(verify).toContain("html: twoStepTurnedOnHtml()");
  });

  it('both setup screens ask for the proof through the shared step', () => {
    for (const screen of ['components/TwoFactorSetup.tsx', 'app/founder/settings/SecuritySection2FA.tsx']) {
      const code = src(screen);
      expect(code, screen).toContain('startTwoStepSetup(');
      expect(code, screen).toContain('<TwoStepRecheckField');
      expect(code, screen).not.toContain("JSON.stringify({ action: 'generate' })");
    }
  });
});

describe('link preview for listing forms', () => {
  const route = src('app/api/og/route.ts');
  it('has its own low limit, not the general one', () => {
    expect(route).toContain('checkRateLimit(linkPreviewRateLimit, `og:${session.userId}`)');
    expect(route).not.toContain('apiRateLimit');
    expect(src('lib/rate-limit.ts')).toMatch(/linkPreviewRateLimit[\s\S]{0,120}slidingWindow\(10, "1 m"\)/);
  });
  it('refuses our own sites, before fetching and after a redirect', () => {
    const own = /(^|\.)udyaibase\.com$/i;
    for (const host of ['udyaibase.com', 'admin.udyaibase.com', 'MEDIA.udyaibase.com']) expect(own.test(host), host).toBe(true);
    for (const host of ['notudyaibase.com', 'udyaibase.com.evil.example', 'github.com']) expect(own.test(host), host).toBe(false);
    expect(route).toContain('const OWN_SITE = /(^|\\.)udyaibase\\.com$/i;');
    expect(route.indexOf('OWN_SITE.test(parsedUrl.hostname)')).toBeLessThan(route.indexOf('await fetchPublicHtml('));
    expect(route).toContain('OWN_SITE.test(page.finalUrl.hostname)');
  });
});
