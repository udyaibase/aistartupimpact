import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

vi.mock('@udyaibase/database', () => ({ prisma: {} }));

import { founderMustHaveError, founderMustHaveErrors, withHttps } from '@udyaibase/utils/tool-required';
import { GATE_PROOF_REUSE_DAYS, gateProofEmail } from '@/lib/founder/access-gate';

const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8');

/**
 * Found by submitting a startup both ways on the dev site (16 December 2026): a founder who had just proven the
 * company domain at the gate was asked to prove it again after submitting; a LinkedIn link without https:// was
 * refused; and step 2 named one missing field per tap.
 */

describe('the gate proof stands in for the listing proof', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);
  const proven = { accessVerifiedAt: daysAgo(0), accessMethod: 'EMAIL', accessDomain: 'guavaai.test', companyEmail: 'Ravi@guavaai.test', companyEmailVerified: true };

  it('accepts a recent work-email proof of the same domain', () => {
    expect(gateProofEmail(proven, 'guavaai.test', now)).toBe('ravi@guavaai.test');
    expect(gateProofEmail({ ...proven, accessVerifiedAt: daysAgo(GATE_PROOF_REUSE_DAYS - 1) }, 'guavaai.test', now)).toBe('ravi@guavaai.test');
  });

  it('refuses anything weaker', () => {
    expect(gateProofEmail(null, 'guavaai.test', now)).toBeNull();
    // Another domain, even a look-alike or a parent of it.
    expect(gateProofEmail(proven, 'otherai.test', now)).toBeNull();
    expect(gateProofEmail(proven, 'evil-guavaai.test', now)).toBeNull();
    expect(gateProofEmail(proven, '', now)).toBeNull();
    // Too old, or dated in the future.
    expect(gateProofEmail({ ...proven, accessVerifiedAt: daysAgo(GATE_PROOF_REUSE_DAYS + 1) }, 'guavaai.test', now)).toBeNull();
    expect(gateProofEmail({ ...proven, accessVerifiedAt: daysAgo(-1) }, 'guavaai.test', now)).toBeNull();
    // Gate not passed, passed by DNS, or the email never confirmed.
    expect(gateProofEmail({ ...proven, accessVerifiedAt: null }, 'guavaai.test', now)).toBeNull();
    expect(gateProofEmail({ ...proven, accessMethod: 'DNS' }, 'guavaai.test', now)).toBeNull();
    expect(gateProofEmail({ ...proven, companyEmailVerified: false }, 'guavaai.test', now)).toBeNull();
    // The stored email is not on the domain.
    expect(gateProofEmail({ ...proven, companyEmail: 'ravi@personalmail.test' }, 'guavaai.test', now)).toBeNull();
  });

  it('submitting uses it only when the contact email is not already proof', () => {
    const action = src('app/founder/startups/actions.ts');
    expect(action).toContain('!emailMatchesDomain(contactEmail, companyDomain) ? await gateProofFor(session.userId, companyDomain) : null');
    expect(action).toContain("await markStartupVerified(prisma, startupId, companyDomain, session.userId, { method: 'EMAIL', email: proofEmail });");
  });
});

describe('LinkedIn link and step 2 messages', () => {
  it('completes a link typed without https:// and leaves other schemes for the checks to judge', () => {
    expect(withHttps('linkedin.com/company/guava')).toBe('https://linkedin.com/company/guava');
    expect(withHttps('  www.linkedin.com/company/guava ')).toBe('https://www.linkedin.com/company/guava');
    expect(withHttps('https://linkedin.com/company/guava')).toBe('https://linkedin.com/company/guava');
    expect(withHttps('')).toBe('');
    expect(withHttps(null)).toBe('');
    for (const bad of ['http://linkedin.com/company/x', 'javascript:alert(1)', 'data:text/html,x']) {
      expect(withHttps(bad)).toBe(bad);
      expect(founderMustHaveError({ linkedinUrl: withHttps(bad), headquarters: 'Pune' })).toMatch(/linkedin\.com address/);
    }
    // Completed, but still not LinkedIn.
    expect(founderMustHaveError({ linkedinUrl: withHttps('evil.example/company/x'), headquarters: 'Pune' })).toMatch(/linkedin\.com address/);
    expect(founderMustHaveError({ linkedinUrl: withHttps('linkedin.com/company/guava'), headquarters: 'Pune' })).toBeNull();
  });

  it('names every missing must-have at once', () => {
    expect(founderMustHaveErrors({ linkedinUrl: '', headquarters: '' })).toEqual(['Add your LinkedIn page.', 'Choose your headquarters.']);
    expect(founderMustHaveErrors({ linkedinUrl: 'https://linkedin.com/company/x', headquarters: 'Pune' })).toEqual([]);
    // The single-message form still gives the first one (the tool form and the server use it).
    expect(founderMustHaveError({ linkedinUrl: '', headquarters: '' })).toBe('Add your LinkedIn page.');
  });

  it('the form and the server both complete the link', () => {
    const form = src('components/founder/StartupForm.tsx');
    expect(form).toContain('found.push(...founderMustHaveErrors({ linkedinUrl: withHttps(formData.linkedinUrl), headquarters: formData.headquartersCity }));');
    expect(form).toContain('linkedinUrl: withHttps(formData.linkedinUrl) || undefined,');
    const action = src('app/founder/startups/actions.ts');
    expect(action.split('if (data.linkedinUrl) data.linkedinUrl = withHttps(data.linkedinUrl);').length - 1).toBe(2);
  });
});

describe('the rest of the friction list', () => {
  const form = src('components/founder/StartupForm.tsx');
  const toolForm = src('components/founder/ToolForm.tsx');
  const gateRoute = src('app/api/founder/access/route.ts');

  it('a missing logo does not hold a founder on step 1, but submitting still needs it', () => {
    expect(form).toContain('const problems = problemsFor(step, domain).filter((p) => p !== LOGO_MISSING);');
    expect(form).toContain('if (!formData.logoUrl) found.push(LOGO_MISSING);');
    // Submit checks everything else first, then the logo, and stays on Review where the uploader is shown.
    expect(form).toContain('if (!formData.logoUrl) { setError(LOGO_MISSING); setErrorShown((n) => n + 1); scrollTop(); return; }');
    expect(form).toContain('{step === 3 && !formData.logoUrl && (');
    expect(form).toContain('Add your logo to submit.');
  });

  it('funding stage and founded year are chosen, never pre-filled for a new startup', () => {
    expect(form).toContain("stage: '', status: 'ACTIVE' };");
    expect(form).toContain('{isNew && <option value="">Choose stage</option>}');
    expect(form).toContain("(startup.foundedYear || (isNew ? '' : new Date().getFullYear()))");
    // Both are still required before step 2 can be left.
    expect(form).toContain("if (!formData.stage) found.push('Choose a funding stage.');");
    expect(form).toContain("found.push('Enter the year you were founded.');");
  });

  it('the review screen shows plain words, not stored codes', () => {
    expect(form).toContain('stageLabel(formData.stage)');
    expect(form).toContain('STATUS_LABELS[formData.status]');
    expect(form).not.toContain("(formData.stage || '').replace(/_/g, ' ')");
  });

  it('the tool form completes a LinkedIn link and names every must-have on an edit', () => {
    expect(toolForm).toContain('linkedinUrl: withHttps(formData.linkedinUrl) || undefined,');
    expect(toolForm).toContain("founderMustHaveErrors({ linkedinUrl: withHttps(formData.linkedinUrl), headquarters: formData.headquartersCountry }).join(' ') || null;");
    expect(src('app/founder/tools/actions.ts').split('if (data.linkedinUrl) data.linkedinUrl = withHttps(data.linkedinUrl);').length - 1).toBe(2);
  });

  it('the gate opens without a second code only for a confirmed sign-in email on that domain', () => {
    const at = gateRoute.indexOf('if (emailMatchesDomain(session.email, checked.domain) && !(await workEmailProblem(session.email, checked.domain)) && (await founderAlreadyOwnsEmail(session.userId, session.email))) {');
    expect(at).toBeGreaterThan(0);
    // After the website itself has been accepted and saved, never before.
    expect(at).toBeGreaterThan(gateRoute.indexOf("if (!checked.ok) return err(checked.error, 400, { field: 'website' });"));
    expect(gateRoute.slice(at, at + 700)).toContain("await grantFounderAccess(session.userId, checked.domain, { method: 'EMAIL', email: session.email.toLowerCase() });");
  });
});

describe('after submitting a startup that is already verified', () => {
  it('shows only the success card: no page title and no progress bar with a Verify step', () => {
    const form = src('components/founder/StartupForm.tsx');
    expect(form).toContain('{!verified && <PhaseBar phase="verify" />}');
    expect(form).not.toContain("<PhaseBar phase={verified ? 'done' : 'verify'} />");
    const page = src('app/founder/startups/new/page.tsx');
    expect(page).toMatch(/\{!s\.isVerified && \(\s*<div>\s*<h1 className="portal-title">Add your startup<\/h1>/);
  });
});

describe('no Verify step is shown or promised when submitting verifies by itself', () => {
  const form = src('components/founder/StartupForm.tsx');
  const page = src('app/founder/startups/new/page.tsx');

  it('the page passes the domain proven at the gate, using the same rule as the server', () => {
    expect(page).toContain('const provenDomain = user?.accessDomain && gateProofEmail(user, user.accessDomain) ? user.accessDomain : null;');
    expect(page).toContain('provenDomain={provenDomain}');
    expect(page).toContain('`Three short steps. ${provenDomain} is already verified.`');
  });

  it('the form drops the Verify segment and says "Submit startup" only for that domain or a confirmed work contact email', () => {
    expect(form).toContain('(siteDomain === provenDomain || (contactConfirmed && contactEmail.trim().toLowerCase().endsWith(`@${siteDomain}`)))');
    expect(form).toContain('noVerify={autoVerify}');
    expect(form).toContain("autoVerify ? 'Submit startup' : 'Submit & verify'");
    expect(form).toContain('{!noVerify && (');
  });

  it('the success card says what the founder can post next', () => {
    expect(form).toContain('While you wait');
    for (const href of ['/founder/content/new?type=STARTUP_UPDATE', '/founder/milestones/new', '/founder/content/new?type=FOUNDER_STORY']) {
      expect(form, href).toContain(`href: '${href}'`);
    }
  });
});

describe('the founder profile from onboarding opens the Team step already filled', () => {
  it('name, role, previous role, bio, photo, LinkedIn and X are all carried over', () => {
    const page = src('app/founder/startups/new/page.tsx');
    for (const line of ["name: user.name,", "role: user.role || 'Founder',", "prev: user.previousCompany || '',", "bio: user.bio || '',", "avatar: user.avatar || '',", "linkedin: user.linkedin || '',", "twitter: user.twitter || '',"]) {
      expect(page, line).toContain(line);
    }
    expect(src('components/founder/StartupForm.tsx')).toContain("? [{ ...initialFounder, prev: initialFounder.prev || '', twitter: initialFounder.twitter || '' }]");
  });
});

describe('the website field is a lookup: already listed, or free to add', () => {
  const form = src('components/founder/StartupForm.tsx');

  it('works without https:// and saves the completed address', () => {
    expect(form).toContain('if (!isWebUrl(withHttps(url))) {');
    expect(form).toContain('const r = await checkStartupDomainAction(withHttps(url));');
    expect(form).toContain('websiteUrl: withHttps(formData.websiteUrl),');
    expect(form).toContain("found.push('Add your website, like yourcompany.com');");
  });

  it('gives an answer either way', () => {
    expect(form).toContain('is already listed on Udyaibase.');
    expect(form).toContain('Claim it instead →');
    expect(form).toContain('Not listed yet. You can add it.');
    // Still blocks Continue when it is already listed.
    expect(form).toContain("if (domain.status === 'listed' || domain.status === 'yours') found.push('This startup is already listed. See the note under Website.');");
  });
});

describe('the success card sits in the middle of the screen', () => {
  it('when the startup is already verified and the card is all there is', () => {
    expect(src('app/founder/startups/new/page.tsx')).toContain("s.isVerified ? 'min-h-[calc(100dvh-10rem)] flex flex-col justify-center' : 'space-y-6 pt-2 md:pt-4'");
  });
});

describe('the form is three steps: Basics, Details, Review', () => {
  const form = src('components/founder/StartupForm.tsx');

  it('Team and Funding & FAQs are not steps of their own', () => {
    const steps = form.slice(form.indexOf('const STEPS = ['), form.indexOf('] as const;', form.indexOf('const STEPS = [')));
    expect(steps.match(/title: '/g)?.length).toBe(3);
    expect(steps).toContain("title: 'Basics'");
    expect(steps).toContain("title: 'Details'");
    expect(steps).toContain("title: 'Review'");
    expect(form).not.toMatch(/step === 4|step === 5|goTo\(5\)/);
  });

  it('they open from the Review step, and a missing founder still stops the submit there', () => {
    expect(form).toContain("['team', 'Team',");
    expect(form).toContain("['extras', 'Funding and FAQs', 'Optional',");
    expect(form).toContain("if (teamProblem) { setError(teamProblem); setErrorShown((n) => n + 1); showPart('team'); return; }");
    expect(form).toContain("if (n === 3 && !foundersDetails.some(f => f.name.trim())) found.push('Add at least one founder.');");
    // The Review rows for them open the part instead of going to a step that no longer exists.
    expect(form).toContain('onClick={() => (r.part ? showPart(r.part) : goTo(r.step))}');
  });
});

describe('how long adding a startup takes is recorded', () => {
  it('as a bounded number on the submission record, with nothing personal', () => {
    const action = src('app/founder/startups/actions.ts');
    expect(action).toContain('Math.min(Math.max(Math.round(Number(timing?.seconds)), 0), 86_400)');
    expect(action).toContain("metadata: { name: data.name, ...(formSeconds !== null ? { formSeconds } : {}) }");
    expect(src('components/founder/StartupForm.tsx')).toContain('submitStartupAction(buildPayload(), { seconds: Math.round((Date.now() - startedAt.current) / 1000) })');
  });
});

describe('the site welcome lets a founder go straight to adding their startup', () => {
  it('only when "building a startup" is chosen, and it saves what was chosen first', () => {
    const welcome = src('app/onboarding/OnboardingClient.tsx');
    expect(welcome).toContain("{intents.includes('founder_builder') && (");
    expect(welcome).toContain('Add my startup now');
    const at = welcome.indexOf('const handleFounderShortcut = async () => {');
    expect(welcome.slice(at, at + 500)).toContain('await completeOnboarding({ intents, topics, newsletter });');
    expect(welcome.slice(at, at + 500)).toContain("window.location.assign(returnTo === '/' ? '/founder/startups/new' : returnTo)");
  });
});

describe('phone-width polish on the founder setup screens', () => {
  it('the contact email badge is only a tick on phones, so a long address is readable', () => {
    const field = src('components/founder/ContactEmailField.tsx');
    expect(field).toContain("confirmed ? 'pr-10 sm:pr-28' : ''");
    expect(field).toContain('<span className="sr-only sm:not-sr-only">Confirmed</span>');
  });

  it('a founder card stacks LinkedIn and X on phones', () => {
    expect(src('components/shared/FoundersDetailsManager.tsx')).toContain('grid grid-cols-1 sm:grid-cols-2 gap-3');
  });

  it('team size survives a refresh in the tab only, never in the lasting draft', () => {
    const form = src('components/founder/StartupForm.tsx');
    expect(form).toContain('sessionStorage.setItem(`${draftKey}:team-size`, String(formData.employeeCount));');
    expect(form).toContain('sessionStorage.getItem(`${draftKey}:team-size`)');
    // The lasting draft still leaves it out.
    const saved = form.slice(form.indexOf('const companyDetails = {'), form.indexOf('localStorage.setItem(draftKey,'));
    expect(saved).not.toContain('employeeCount');
    // And it is cleared once the startup is submitted.
    expect(form).toContain('sessionStorage.removeItem(`${draftKey}:team-size`); } catch');
  });
});

describe('editing a startup shows what was saved', () => {
  it('the "how your product uses AI" answer reaches the edit form (it showed empty before 16 December 2026)', () => {
    const page = readFileSync(join(__dirname, '../../app/founder/startups/[slug]/page.tsx'), 'utf8');
    expect(page).toContain("aiUseCase: startup.aiUseCase || '',");
  });
});
