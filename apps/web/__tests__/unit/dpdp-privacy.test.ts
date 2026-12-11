import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validatePrivacyRequest, replyDueDate, daysLeft, REPLY_DAYS, LEGAL_LIMIT_DAYS } from '@udyaibase/utils/privacy-requests';
import { dailyPseudonym } from '@/lib/privacy/pseudonym';
import { applyConsentText } from '@/lib/jobs/consent';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

describe('a person’s request about their data', () => {
  const base = { kind: 'GRIEVANCE', name: 'Asha Rao', email: 'Asha@Example.com', details: 'My application still shows after I deleted it.' };
  it('accepts a complete request and tidies it', () => {
    const r = validatePrivacyRequest({ ...base, portal: 'HIRING' });
    expect(r.ok && r.data).toMatchObject({ kind: 'GRIEVANCE', email: 'asha@example.com', portal: 'HIRING' });
  });
  it('says what is missing, on the right field', () => {
    expect(validatePrivacyRequest({ ...base, kind: 'DELETE_EVERYONE' })).toMatchObject({ ok: false, field: 'kind' });
    expect(validatePrivacyRequest({ ...base, email: 'not-an-email' })).toMatchObject({ ok: false, field: 'email' });
    expect(validatePrivacyRequest({ ...base, details: 'short' })).toMatchObject({ ok: false, field: 'details' });
    expect(validatePrivacyRequest({ ...base, kind: 'ERASURE', details: '' })).toMatchObject({ ok: true }); // nothing to explain
  });
  it('a nominee needs a name and their own email', () => {
    const nom = { ...base, kind: 'NOMINATION', details: '' };
    expect(validatePrivacyRequest(nom)).toMatchObject({ ok: false, field: 'nomineeName' });
    expect(validatePrivacyRequest({ ...nom, nomineeName: 'Ravi Rao', nomineeEmail: 'asha@example.com' })).toMatchObject({ ok: false, field: 'nomineeEmail' });
    const ok = validatePrivacyRequest({ ...nom, nomineeName: 'Ravi Rao', nomineeEmail: 'ravi@example.com', nomineeRelation: 'Spouse' });
    expect(ok.ok && ok.data).toMatchObject({ nomineeName: 'Ravi Rao', nomineeEmail: 'ravi@example.com', nomineeRelation: 'Spouse' });
  });
  it('strips markup, and the reply date is inside the legal limit', () => {
    const r = validatePrivacyRequest({ ...base, name: '<b>Asha</b>' });
    expect(r.ok && r.data.name).toBe('bAsha/b');
    expect(REPLY_DAYS).toBeLessThanOrEqual(LEGAL_LIMIT_DAYS);
    const from = new Date('2026-12-10T00:00:00Z');
    expect(daysLeft(replyDueDate(from), from)).toBe(REPLY_DAYS);
    expect(daysLeft(replyDueDate(from), new Date('2027-02-01T00:00:00Z'))).toBeLessThan(0);
  });
});

describe('our own visit and search counts are anonymous', () => {
  it('the stand-in is not the IP address, cannot be decoded, and changes every day', () => {
    const today = dailyPseudonym('203.0.113.9', new Date('2026-12-10T10:00:00Z'));
    expect(today).toMatch(/^[0-9a-f]{16}$/);
    expect(today).not.toContain('203');
    expect(dailyPseudonym('203.0.113.9', new Date('2026-12-10T23:00:00Z'))).toBe(today);
    expect(dailyPseudonym('203.0.113.9', new Date('2026-12-11T10:00:00Z'))).not.toBe(today);
    expect(dailyPseudonym('203.0.113.10', new Date('2026-12-10T10:00:00Z'))).not.toBe(today);
  });
  it('page views keep no browser string and search keeps no IP address', () => {
    expect(src('lib/analytics.ts')).toContain('userAgent: null,');
    const search = src('app/api/search/route.ts');
    expect(search).not.toMatch(/\$\{clientIp\(request\)\},/);
    expect(search).not.toContain("toString('base64')");
    expect(search.match(/dailyPseudonym\(clientIp\(request\)\)/g)?.length).toBe(2);
  });
  it('error monitoring records no screens and attaches no personal details', () => {
    const client = src('sentry.client.config.ts');
    expect(client).not.toContain('replayIntegration');
    expect(client).not.toContain('replaysSessionSampleRate');
    for (const f of ['sentry.client.config.ts', 'sentry.server.config.ts', 'sentry.edge.config.ts']) expect(src(f)).toContain('sendDefaultPii: false');
  });
});

describe('notice, age and consent where data is collected', () => {
  it('every sign-up and registration says 18 or older and links the policy', () => {
    for (const f of ['components/auth/SignInModal.tsx', 'components/TermsAcceptanceModal.tsx', 'app/(public)/organizer/login/page.tsx', 'components/employer/signup/SignupFlow.tsx', 'components/jobs/CandidateSignIn.tsx', 'app/(public)/events/[slug]/RegistrationModal.tsx', 'components/embed/EmbedRegistrationForm.tsx']) {
      const text = src(f);
      expect(text, f).toMatch(/18 or older/);
      expect(text, f).toMatch(/href="\/privacy"/);
      expect(text, f).not.toMatch(/\/privacy-policy|\/terms-and-conditions/); // pages that do not exist
    }
    expect(applyConsentText('Acme')).toMatch(/18 or older/);
  });
  it('acceptance and the age confirmation are recorded for each kind of account', () => {
    expect(src('app/api/user/auth/signup/route.ts')).toContain('"ageConfirmedAt" = NOW()');
    expect(src('app/api/user/accept-terms/route.ts')).toContain('"ageConfirmedAt"');
    expect(src('app/api/organizer/auth/signup/route.ts')).toContain('termsAcceptedAt: new Date(), termsVersion: CURRENT_TERMS_VERSION, ageConfirmedAt: new Date()');
    expect(src('lib/employer/signup.ts')).toContain('termsAcceptedAt: new Date(), termsVersion: CURRENT_TERMS_VERSION, ageConfirmedAt: new Date()');
  });
  it('the newsletter is never bundled with a download', () => {
    expect(src('app/api/funding-report/download/route.ts')).toContain("if (body.newsletter === true) await subscribeWithConsent(email, 'funding_free');");
    expect(src('app/(public)/funding/FundingDownloads.tsx')).not.toContain('function Consent(');
  });
});

describe('erasure and retention', () => {
  it('deleting a site account erases what is tied to the person’s email', () => {
    const route = src('app/api/user/delete-account/route.ts');
    expect(route).toContain('await erasePersonByEmail(user.email, user.id);');
    expect(route.indexOf('erasePersonByEmail(user.email')).toBeLessThan(route.indexOf('prisma.webUser.deleteMany'));
    const erase = src('lib/privacy/erase-by-email.ts');
    for (const part of ['eraseApplication(a.id)', 'eventRegistration.updateMany', 'jobAlertSubscription.deleteMany', 'newsletterSubscriber.deleteMany', 'eventSubscriber.deleteMany', 'jobBoardCareersSubscriber.deleteMany']) expect(erase).toContain(part);
  });
  it('the daily job removes attendee details a year after the event and old visit and search records', () => {
    const job = src('app/api/admin/data-retention/route.ts');
    expect(job).toContain('anonymiseOldRegistrations(now)');
    expect(src('lib/privacy/erase-by-email.ts')).toContain('event: { endAt: { lt: yearAgo } }');
    // Old IP codes from before they were keyed are cleared too.
    expect(job).toContain('data: { userAgent: null, ipHash: null }');
    expect(job).toContain('prisma.affiliateClick.updateMany');
    expect(job).toContain('prisma.pageView.deleteMany');
    expect(job).toContain('prisma.searchQuery.deleteMany');
  });
  it('the copy of a person’s data includes applications, registrations, alerts and history', () => {
    const route = src('app/api/user/export-data/route.ts');
    for (const part of ['jobBoardApplication.findMany', 'eventRegistration.findMany', 'jobAlertSubscription.findMany', 'webUserInteraction.findMany', 'privacyRequest.findMany', 'sharedWith']) expect(route).toContain(part);
  });
});

describe('remaining DPDP items', () => {
  it('the 18-or-older confirmation is an explicit tick box, and the server refuses without it', () => {
    for (const form of ['app/(public)/events/[slug]/RegistrationModal.tsx', 'components/embed/EmbedRegistrationForm.tsx']) {
      expect(src(form)).toContain('I confirm I am 18 or older.');
      expect(src(form)).toContain('useState(false);\n'.replace('useState', 'setAgeConfirmed] = useState'));
    }
    for (const form of ['app/(public)/organizer/login/page.tsx', 'components/employer/signup/SignupFlow.tsx']) {
      expect(src(form)).toContain('I confirm I am 18 or older.');
      expect(src(form)).toContain('[agree, setAgree] = useState(false)');
    }
    for (const api of ['app/api/events/register/route.ts', 'app/api/events/tickets/checkout/route.ts', 'app/api/embed/register/route.ts']) expect(src(api)).toContain('body.ageConfirmed !== true');
    expect(src('app/api/organizer/auth/signup/route.ts')).toContain('body.agreeToTerms !== true');
    expect(src('app/api/employer/signup/route.ts')).toContain('b.agree !== true');
  });
  it('a subscriber can turn off open and click counting, and nothing is recorded once they have', () => {
    for (const route of ['app/api/newsletter/track-open/route.ts', 'app/api/newsletter/track-click/route.ts']) {
      const code = src(route);
      expect(code).toContain('"trackingOptOut" AS off');
      expect(code.indexOf('throw new TrackingOff()')).toBeLessThan(code.indexOf('INSERT INTO'));
    }
    const api = src('app/api/newsletter/tracking/route.ts');
    expect(api).toContain("newsletterLinkValid('preferences', email, 'tracking', signature)");
    expect(api).not.toContain('export async function GET');
    const send = readFileSync(join(__dirname, '..', '..', '..', 'admin', 'app', '(dashboard)', 'newsletter-admin', 'actions.ts'), 'utf8');
    expect(send).toContain("const trackedBody = trackingOff ? htmlBody : wrapLinksWithTracking(htmlBody, email, campaignId);");
    expect(send).toContain("const pixel = trackingOff ? ''");
    expect(send).toContain('Stop counting mine');
    expect(src('app/(public)/privacy/page.tsx')).toContain('You can turn this off for your address');
  });
  it('the notice is offered in eighteen Indian languages, each complete', async () => {
    const { NOTICES, NOTICE_LANGUAGES } = await import('@/app/(public)/privacy/notice-translations');
    expect(NOTICE_LANGUAGES.map((l) => l.code)).toEqual(['hi', 'te', 'ta', 'kn', 'ml', 'mr', 'bn', 'gu', 'pa', 'or', 'as', 'ur', 'ne', 'kok', 'mai', 'doi', 'sd', 'sa']);
    expect(NOTICE_LANGUAGES.every((l) => l.english !== l.code)).toBe(true);
    expect(NOTICES.ur.dir).toBe('rtl');
    expect(NOTICES.sd.dir).toBe('rtl');
    for (const [code, n] of Object.entries(NOTICES)) {
      expect(n.sections, code).toHaveLength(8);
      expect(n.sections[7].body, code).toContain('privacy@udyaibase.com');
      const text = JSON.stringify(n);
      for (const fact of ['18', '30', '12', 'Razorpay', 'Data Fiduciary']) expect(text, `${code} mentions ${fact}`).toContain(fact);
      expect(n.title && n.note && n.requestLink).toBeTruthy();
    }
    expect(src('app/(public)/privacy/[lang]/page.tsx')).toContain('export const dynamicParams = false');
  });
});

