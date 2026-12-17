import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * Bugs found in a hunt through the older code on 17 December 2026. Each test names the bug it keeps fixed.
 */
describe('tickets and seats', () => {
  const tickets = src('lib/events/tickets.ts');
  it('a payment that lands after the event was cancelled or deleted is refunded, not turned into a ticket', () => {
    expect(tickets).toContain("const eventOff = !ev || !!ev.deletedAt || ev.status === 'CANCELLED';");
    expect(tickets).toContain('if (eventOff || (!holdValid &&');
  });
  it('a new checkout never reuses a row that still records a refund owed', () => {
    expect(tickets).toContain("existing.paymentStatus === 'REFUND_PENDING' || (existing.status === 'CANCELLED' && existing.paymentStatus === 'PAID')");
  });
  it('free sign-ups and the waitlist count seats that are being paid for right now', () => {
    expect(src('lib/events/register-event.ts')).toMatch(/"registrationCount" \+ \(\s+SELECT COUNT\(\*\) FROM "EventRegistration" h[\s\S]{0,200}PENDING_PAYMENT/);
    expect(src('lib/events/waitlist.ts')).toContain('- ev.registrationCount - holds;');
  });
  it('a free ticket type with a quantity stops at that quantity', () => {
    expect(src('lib/events/register-event.ts')).toContain('if (taken >= t.quantity) throw new RegistrationError(');
  });
  it('a ticket that was refunded is not reported to the buyer as a success', () => {
    const verify = src('app/api/events/tickets/verify/route.ts');
    expect(verify.indexOf('if (r === "already") {')).toBeLessThan(verify.lastIndexOf('{ success: true }'));
  });
  it('payment receipts stay within the 40 characters the provider accepts', () => {
    for (const f of ['route.ts', 'upgrade/route.ts', 'social-posts/route.ts', 'zones/extend/route.ts']) {
      const m = src(`app/api/founder/advertise/${f}`).match(/receipt: `(adv_[a-z]+_)\$\{[^}]+\.slice\(0, 16\)\}_\$\{Date\.now\(\)\}`/);
      expect(m, f).not.toBeNull();
      expect(m![1].length + 16 + 1 + 13, f).toBeLessThanOrEqual(40);
    }
  });
});

describe('discount codes', () => {
  it('both checkouts look for an earlier open order with the code before creating a new one', () => {
    const emp = src('app/api/employer/billing/checkout/route.ts');
    expect(emp.indexOf('await earlierCheckout(quote, purchase, price.total)')).toBeGreaterThan(-1);
    expect(emp.indexOf('await earlierCheckout(')).toBeLessThan(emp.indexOf('rzp.orders.create('));
    const host = src('app/api/organizer/billing/checkout/route.ts');
    expect(host.indexOf('await earlierCheckout(quote, purchase, price.total)')).toBeGreaterThan(-1);
    expect(host.indexOf('await earlierCheckout(')).toBeLessThan(host.indexOf('await createRazorpayOrder('));
  });
});

describe('events', () => {
  const route = src('app/api/organizer/events/[eventId]/route.ts');
  it('only a link made for it can erase a person\'s event data (an unsubscribe link cannot)', () => {
    expect(src('app/api/events/delete-my-data/route.ts')).toContain("if (payload.purpose !== 'event-data-delete') throw");
  });
  it('an event that was never live cannot be marked postponed, completed or cancelled (which the public page shows)', () => {
    expect(route).toContain('["DRAFT", "PENDING_REVIEW"].includes(event.status) && ["POSTPONED", "COMPLETED", "CANCELLED"].includes(data.status)');
  });
  it('deleting an already deleted event does nothing (no second round of emails)', () => {
    expect(route).toContain('if (event.deletedAt) return NextResponse.json({ success: true });');
  });
  it('an event that has started but not ended is still listed as upcoming', () => {
    const search = src('lib/events/search.ts');
    expect(search).toContain('timeframe === "upcoming" ? sql`AND e."endAt" >= ${now}::timestamp`');
  });
  it('the sitemap lists only events the public can open', () => {
    expect(src('app/(public)/events/sitemap.ts')).toContain(`status IN ('PUBLISHED', 'COMPLETED', 'POSTPONED') AND visibility = 'PUBLIC'`);
  });
  it('approving or promoting by hand is held to the plan\'s limit, not only the host\'s capacity', () => {
    expect(src('app/api/organizer/registrations/bulk/route.ts')).toContain('registrationLimit(effectiveHostPlan(reg.event.organizer), reg.event)');
  });
});

describe('sign-in and accounts', () => {
  it('changing a website account\'s email keeps two-step sign-in and signs out old devices', () => {
    const r = src('app/api/verify-email-change/route.ts');
    const user = r.slice(r.indexOf("if (type === 'user')"), r.indexOf("if (type === 'employer')"));
    expect(user).toContain('await endAccountSessions(user.email)');
    expect(user).toContain('tx.accountTwoFactor.updateMany({ where: { email: oldKey }, data: { email: newKey } })');
  });
  it('a password cannot be set without the current one when another record of the same person has a password', () => {
    expect(src('app/api/user/profile/password/route.ts')).toContain('} else if (!(await confirmAccountPassword(email, currentPassword))) {');
  });
  it('the one-click unsubscribe for "now hiring" emails is let through the request guard', () => {
    expect(src('middleware.ts')).toContain("pathname === '/api/jobs/notify/unsubscribe'");
  });
});

describe('second round: the items that needed a design choice', () => {
  it('a sign-up code is proof only in the browser that typed it', async () => {
    const { otpProofValid, otpProofValue } = await import('@/lib/otp-proof');
    const now = Date.UTC(2026, 11, 17, 6);
    const v = otpProofValue('Asha@Example.com', 'signup', now);
    expect(otpProofValid(v, 'asha@example.com', 'signup', now + 60_000)).toBe(true);
    expect(otpProofValid(v, 'someone@else.com', 'signup', now)).toBe(false); // another address
    expect(otpProofValid(v, 'asha@example.com', 'login', now)).toBe(false); // another purpose
    expect(otpProofValid(v, 'asha@example.com', 'signup', now + 31 * 60_000)).toBe(false); // too late
    expect(otpProofValid(v.slice(0, -1) + (v.endsWith('0') ? '1' : '0'), 'asha@example.com', 'signup', now)).toBe(false); // altered
    for (const junk of [undefined, null, '', 'abc', '.', '9999999999.zz']) expect(otpProofValid(junk as any, 'asha@example.com', 'signup', now)).toBe(false);
    // Both sign-up routes ask for it before the code is used up.
    for (const f of ['app/api/user/auth/signup/route.ts', 'app/api/auth/signup/route.ts']) {
      const r = src(f);
      expect(r.indexOf('otpProofValid(request.cookies.get(OTP_PROOF_COOKIE)?.value, email,'), f).toBeGreaterThan(-1);
      expect(r.indexOf('otpProofValid('), f).toBeLessThan(r.indexOf('await consumeVerifiedOtp('));
    }
    expect(src('app/api/auth/otp/verify/route.ts')).toContain('response.cookies.set(OTP_PROOF_COOKIE, otpProofValue(email, proofFor), otpProofCookieOptions)');
  });

  it('an address that unsubscribed is re-subscribed only from its own inbox, and the form does not say who is on the list', () => {
    const r = src('app/api/newsletter/subscribe/route.ts');
    const branch = r.slice(r.indexOf('if (existing.length > 0) {'), r.indexOf('// New subscriber'));
    expect(branch).not.toContain('"isActive" = true');
    expect(branch).toContain('newsletterConfirmHtml(');
    expect(branch).toContain('pending: true');
    expect(r).not.toContain('already subscribed\'');
    expect(src('app/api/newsletter/confirm/route.ts')).toContain('"unsubscribedAt" = NULL');
  });

  it('founder "resend verification" gives one answer whatever the account', () => {
    const r = src('app/api/founder/auth/resend-verification/route.ts');
    expect(r).not.toContain('already verified. You can login');
    expect(r).not.toContain('Verification email sent!');
    expect(r.match(/If an account exists with this email, a verification link has been sent\./g)?.length).toBe(3);
  });

  it('the older Google callback refuses an answer this browser did not ask for', () => {
    const r = src('app/api/auth/google/callback/route.ts');
    expect(r.indexOf('readOAuthState(request, "/profile")')).toBeGreaterThan(-1);
    expect(r.indexOf('readOAuthState(')).toBeLessThan(r.indexOf('oauth2.googleapis.com/token'));
  });

  it('one publish at a time per workspace, and the lock is always given back', () => {
    const r = src('app/api/employer/jobs/[id]/status/route.ts');
    expect(r.indexOf('await takePublishLock(session.id)')).toBeLessThan(r.indexOf('await readyToPublish('));
    expect(r).toContain('} finally {\n    if (locked) await releasePublishLock(session.id);');
    expect(r).toContain('if (locked) await releasePublishLock(session.id);\n        const { ok: _ok, status, ...body } = ready;');
  });

  it('AI reviews run one at a time when the allowance is shorter than the batch', () => {
    expect(src('app/api/employer/applications/ai-screen/route.ts')).toContain('const workers = left >= ids.length ? CONCURRENCY : 1;');
  });

  it('one resume upload makes one application', () => {
    const r = src('app/api/jobs/[slug]/apply/route.ts');
    expect(r).toContain("tx.jobBoardResumeUpload.updateMany({ where: { id: upload.id, applicationId: null }");
    expect(r).toContain("if (err?.code === 'UPLOAD_USED')");
  });

  it('an ad upgrade is all or nothing, and a retry does not make a second package', () => {
    const r = src('app/api/webhooks/razorpay-advertise/route.ts');
    const fn = r.slice(r.indexOf('async function handlePackageUpgrade'), r.indexOf('async function handleZoneExtension'));
    expect(fn).toContain('await prisma.$transaction(async (tx) => {');
    expect(fn).toContain('where: { upgradedFromId: fromId }');
    expect(fn).not.toMatch(/await prisma\.adv/);
  });

  it('a host\'s plan promo emails wait for each other and the allowance is read again', () => {
    const r = src('lib/events/promote.ts');
    expect(r).toContain("pg_advisory_xact_lock(hashtext(${'host-promo:' + organizerId}))");
  });

  it('series dates are compared in the event\'s own time zone, and free ticket places are counted live', () => {
    expect(src('lib/events/series.ts')).toContain('startAt: { gte: dayStart(date, tz), lt: dayStart(addDays(date, 1), tz) }');
    expect(src('app/(public)/events/[slug]/page.tsx')).toContain('GREATEST(t."soldCount", (');
  });
});

describe('jobs', () => {
  const status = src('app/api/employer/jobs/[id]/status/route.ts');
  it('a recruiter cannot put a never-published job live with "resume" or "renew" when owners must approve', () => {
    expect(status).toContain("const needsOwner = willOpen && listing.status !== 'OPEN' && !listing.publishedAt && employer.requireJobApproval && session.role === 'RECRUITER';");
    expect(status.indexOf('const willOpen =')).toBeLessThan(status.indexOf('const needsOwner ='));
    expect(status).toContain("if (listing.status === 'CLOSED' && !listing.publishedAt) return");
  });
  it('a huge "posted in the last N days" value no longer breaks the search', () => {
    expect(src('lib/jobs/search.ts')).toContain('Math.min(parsedDays, 3650)');
  });
});
