'use client';

import { aiUseProblem, AI_USE_MIN, AI_USE_MAX } from '@udyaibase/utils/startup-review';
import { founderMustHaveErrors, withHttps } from '@udyaibase/utils/tool-required';
import { useState, useEffect, useRef } from 'react';
import { StatusNote } from './Guidance';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Upload, X, Loader2, ArrowLeft, ArrowRight, Check, BadgeCheck, ShieldCheck, Clock, Pencil, Megaphone, Flag, PenLine } from 'lucide-react';
import { emailVerificationDomain } from '@/lib/startups/listing-domain';
import { submitStartupAction, updateStartupAction, getStartupCategoriesAction, getStartupSectorsAction, getStartupTypesAction, checkStartupDomainAction, lookUpStartupNameAction, type DomainCheck } from '@/app/founder/startups/actions';
import { canLookUpName, type NameMatch } from '@/lib/startups/name-lookup';
import { FormProblemList, SectionLinks, useFormProblems } from '@/components/ui/FormProblems';
import { STARTUP_DESCRIPTION_MAX, STARTUP_TAGLINE_MAX } from '@/lib/founder/listing-validation';
import ContactEmailField from './ContactEmailField';
import StartupDomainVerify from './StartupDomainVerify';
import { FAQManager, type FAQ } from '@/components/shared/FAQManager';
import FundingRoundsManager, { FundingRound, convertToSaveFormat, convertFromDbFormat } from '@/components/shared/FundingRoundsManager';
import FoundersDetailsManager, { FounderDetail } from '@/components/shared/FoundersDetailsManager';
import SocialLinksManager, { SocialLink } from '@/components/shared/SocialLinksManager';
import CityCombobox from '@/components/shared/CityCombobox';
import { STARTUP_CATEGORIES } from '@/lib/categories';
import { AI_ROLES, aiRoleName, type SectorOption } from '@udyaibase/utils/startup-sectors';

interface Startup {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  aiUseCase?: string | null;
  isApproved?: boolean | null;
  websiteUrl?: string | null;
  logoUrl?: string | null;
  stage?: string | null;
  fundingAmount?: number | null;
  teamSize?: number | null;
  foundedYear?: number | null;
  location?: string | null;
  linkedinUrl?: string | null;
  twitterUrl?: string | null;
  socialLinks?: any;
  isVerified?: boolean;
  status?: string;
  [key: string]: any;
}

const STARTUP_STAGES = [
  'BOOTSTRAPPED',
  'IDEA',
  'PRE_SEED',
  'SEED',
  'PRE_SERIES_A',
  'SERIES_A',
  'PRE_SERIES_B',
  'SERIES_B',
  'PRE_SERIES_C',
  'SERIES_C',
  'PRE_SERIES_D',
  'SERIES_D',
  'SERIES_E',
  'SERIES_F',
  'SERIES_G',
  'SERIES_I',
  'SERIES_J',
  'GROWTH',
  'PUBLIC',
];

interface StartupFormProps {
  /** The listing being edited. Without one, this is the form for a new startup. */
  startup?: Startup;
  existingFaqs?: any[];
  existingFundingRounds?: any[];
  /** A new startup starts with its founder filled in. */
  initialFounder?: { name: string; role: string; prev?: string; bio: string; avatar: string; linkedin: string; twitter?: string };
  /** New startup: the founder's sign-in email, offered as the contact email. */
  founderEmail?: string;
  /** New startup already submitted (from ?created=): open on the Verify phase. */
  created?: CreatedStartup | null;
  /** The signed-in founder's id: the unfinished form is kept for this account only. Without it nothing is kept. */
  draftOwner?: string;
  /** A new startup opens with the company name and website the founder gave in onboarding. */
  initialCompany?: { name: string; websiteUrl: string };
  /** The company domain the founder already proved at the portal's gate, if that proof still counts. */
  provenDomain?: string | null;
  /** Shown on a screen of its own (a first startup): leaving goes to the dashboard with a full page load. */
  focused?: boolean;
}

export interface CreatedStartup {
  startupId: string;
  slug: string;
  name: string;
  websiteUrl: string;
  verified: boolean;
  workEmailHint: string | null;
}

const STEPS = [
  { title: 'Basics', hint: 'Search your company first. We check it isn’t already listed.' },
  { title: 'Details', hint: 'Your sector, stage and contact.' },
  { title: 'Review', hint: 'Check, then submit and verify.' },
] as const;

const isWebUrl = (u: string) => /^https?:\/\/[^\s/.]+\.[^\s]{2,}/i.test(u.trim());
const isEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e.trim());
const normEmail = (e: string | null | undefined) => (e ?? '').trim().toLowerCase();
type DomainState = { status: 'idle' | 'checking' } | (DomainCheck & { url: string });

// No stage or year to begin with: a pre-filled "Seed" and this year were wrong for most founders and easy to miss.
const NEW_STARTUP: Startup = { id: '', name: '', slug: '', tagline: '', description: '', stage: '', status: 'ACTIVE' };
/** Shown on the success card: the three things a founder can post from the portal (the same as the Content page). */
const NEXT_STEPS = [
  { href: '/founder/content/new?type=STARTUP_UPDATE', icon: Megaphone, title: 'Post an update', text: 'Share news or progress.' },
  { href: '/founder/milestones/new', icon: Flag, title: 'Add a milestone', text: 'Funding, launch or award.' },
  { href: '/founder/content/new?type=FOUNDER_STORY', icon: PenLine, title: 'Tell your story', text: 'Share your journey.' },
] as const;
/** The message for a missing logo. A new startup may leave step 1 without it; it is asked for before submitting. */
const LOGO_MISSING = 'Upload your logo.';
const STATUS_LABELS: Record<string, string> = { ACTIVE: 'Active', PUBLIC: 'Public', ACQUIRED: 'Acquired', INACTIVE: 'Inactive' };
/** The older draft, shared by everyone who used this browser. It is deleted on arrival: nobody can say whose it is. */
const OLD_SHARED_DRAFT_KEY = 'draft_founder_new_startup';
/** A new startup's unfinished form, kept in this browser for one account only (the id, never the email). */
const newDraftKey = (owner: string | undefined) => (owner ? `draft_founder_new_startup:${owner}` : null);

/** The site's host, to warn when an edit moves a verified listing to another domain. The server makes the final call. */
function hostOf(url: string | null | undefined): string {
  try {
    return new URL(url ?? '').hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return (url ?? '').trim().toLowerCase();
  }
}

/** "PRE_SERIES_A" → "Pre-Series A", "SERIES_B" → "Series B", "PRE_SEED" → "Pre-Seed". */
function stageLabel(stage: string): string {
  const words = stage.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return words[0] === 'Pre' ? `Pre-${words.slice(1).join(' ')}` : words.join(' ');
}

const EDIT_SECTIONS = [
  { id: 'startup-basics', label: 'Basics' }, { id: 'startup-links', label: 'Links' }, { id: 'startup-details', label: 'Company details' },
  { id: 'startup-team', label: 'Founders' }, { id: 'startup-funding', label: 'Funding' }, { id: 'startup-faqs', label: 'FAQs' },
] as const;

/** Used when the admin-managed business model list hasn't been set up. */
const DEFAULT_BUSINESS_MODELS = ['B2B', 'B2C', 'B2B2C', 'D2C', 'B2G', 'Marketplace'];

/** The options plus the listing's saved value, so a renamed or retired option still shows (and can be kept) instead of a blank. */
function withCurrent(options: string[], current?: string | null): string[] {
  return current && !options.includes(current) ? [current, ...options] : options;
}

export default function StartupForm({ startup: existing, existingFaqs = [], existingFundingRounds = [], initialFounder, founderEmail, created, draftOwner, initialCompany, provenDomain, focused = false }: StartupFormProps) {
  const isNew = !existing;
  const draftKey = newDraftKey(draftOwner);
  const startup = existing ?? NEW_STARTUP;
  const [draftLoaded, setDraftLoaded] = useState(!isNew);
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<{ published: string[]; pending: string[] } | null>(null);
  const [logoPreview, setLogoPreview] = useState(startup.logoUrl || '');
  const [startupCategories, setStartupCategories] = useState<string[]>([]);
  const [sectors, setSectors] = useState<SectorOption[]>([]);
  const [businessTypesOptions, setBusinessTypesOptions] = useState<string[]>([]);

  // The lists are managed by admins. If one comes back empty (not set up yet, or a database hiccup), fall back to the
  // site's standard list so the form never shows an empty dropdown that blocks saving.
  useEffect(() => {
    Promise.all([
      getStartupCategoriesAction().catch(() => []),
      getStartupTypesAction().catch(() => []),
      getStartupSectorsAction().catch(() => []),
    ]).then(([cats, types, secs]) => {
      setSectors(secs);
      setStartupCategories((cats as string[]).length ? (cats as string[]) : STARTUP_CATEGORIES.map((c) => c.value));
      setBusinessTypesOptions((types as string[]).length ? (types as string[]) : DEFAULT_BUSINESS_MODELS);
    });
  }, []);

  const [faqs, setFaqs] = useState<FAQ[]>(
    existingFaqs.map((faq, index) => ({
      id: faq.id,
      question: faq.question,
      answer: faq.answer,
      order: faq.order ?? index,
    }))
  );
  // Seed existing funding rounds into the manager
  const [fundingRounds, setFundingRounds] = useState<FundingRound[]>(
    convertFromDbFormat(existingFundingRounds)
  );
  // Seed existing foundersData from startup
  const [foundersDetails, setFoundersDetails] = useState<FounderDetail[]>(
    isNew && initialFounder?.name
      ? [{ ...initialFounder, prev: initialFounder.prev || '', twitter: initialFounder.twitter || '' }]
      : Array.isArray(startup.foundersData)
      ? startup.foundersData.map((f: any) => ({
          name: f.name || '',
          role: f.role || '',
          prev: f.prev || '',
          bio: f.bio || '',
          avatar: f.avatar || '',
          linkedin: f.linkedin || '',
          twitter: f.twitter || '',
        }))
      : []
  );

  const [socialLinks, setSocialLinks] = useState<SocialLink[]>(
    Array.isArray(startup.socialLinks)
      ? startup.socialLinks.map((s: any) => ({
          platform: s.platform || '',
          url: s.url || '',
        }))
      : []
  );


  const [formData, setFormData] = useState({
    name: startup.name || (isNew ? initialCompany?.name ?? '' : ''),
    tagline: startup.tagline,
    description: startup.description,
    aiUseCase: startup.aiUseCase || '',
    websiteUrl: startup.websiteUrl || (isNew ? initialCompany?.websiteUrl ?? '' : ''),
    linkedinUrl: startup.linkedinUrl || '',
    twitterUrl: startup.twitterUrl || '',
    foundedYear: (startup.foundedYear || (isNew ? '' : new Date().getFullYear())) as number | string,
    headquartersCity: startup.headquartersCity || '',
    stage: startup.stage,
    status: startup.status || 'ACTIVE',
    employeeCount: startup.employeeCount?.toString() || '',
    logoUrl: startup.logoUrl || '',
    category: startup.category || '',
    subSector: startup.subSector || '',
    aiRole: startup.aiRole || '',
    businessType: startup.businessType || '',
    totalFundingInr: startup.totalFundingInr ? (Number(startup.totalFundingInr) / 100).toString() : '',
    fundingCurrency: 'INR',
  });


  const formProblems = useFormProblems();
  const taglineCharLimit = STARTUP_TAGLINE_MAX; // the server checks the same number
  // Same limit as the admin startup editor and the server check (STARTUP_DESCRIPTION_MAX).
  const descriptionCharLimit = STARTUP_DESCRIPTION_MAX;
  const taglineCharsRemaining = taglineCharLimit - (formData.tagline?.length || 0);
  const descriptionCharsRemaining = descriptionCharLimit - (formData.description?.length || 0);

  // ----- Step-by-step flow (new startups only) -----
  const [step, setStep] = useState(1);
  // The two parts most founders have nothing to add to (they are already on the team; funding and FAQs are
  // optional) are not steps of their own: they open from the Review step when wanted.
  const [openPart, setOpenPart] = useState<'team' | 'extras' | null>(null);
  const showPart = (part: 'team' | 'extras') => {
    setOpenPart(part);
    requestAnimationFrame(() => document.getElementById(`startup-part-${part}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  // When the form was first opened in this browser, to record how long adding a startup takes.
  const startedAt = useRef<number>(Date.now());
  const [phase, setPhase] = useState<'form' | 'verify' | 'done'>(created ? (created.verified ? 'done' : 'verify') : 'form');
  const [createdInfo, setCreatedInfo] = useState<CreatedStartup | null>(created ?? null);
  const [domainState, setDomainState] = useState<DomainState>({ status: 'idle' });
  // The name lookup that opens step 1: startups already on Udyaibase with this name. A hint, never a block.
  const [nameLookup, setNameLookup] = useState<{ status: 'idle' | 'checking' } | { status: 'done'; for: string; matches: NameMatch[] }>({ status: 'idle' });
  const submittingRef = useRef(false);
  const topRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  // Counts each time Continue is refused, so the list is brought into view and focused even when its text is unchanged.
  const [errorShown, setErrorShown] = useState(0);
  useEffect(() => {
    if (!errorShown) return;
    errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    errorRef.current?.focus({ preventScroll: true });
  }, [errorShown]);

  // Private contact email. `contact` is the address already confirmed (saved, or proven with a code just now).
  const [contactEmail, setContactEmail] = useState(isNew ? (founderEmail ?? '') : (startup.contactEmail ?? ''));
  const [contact, setContact] = useState<{ email: string; proof: string | null }>({ email: isNew ? '' : normEmail(startup.contactEmail), proof: null });
  const contactConfirmed = !!contactEmail.trim() && normEmail(contactEmail) === contact.email;

  // Is a startup on this website already listed? Checked as the founder types (debounced) and again on Continue.
  const domainSeq = useRef(0);
  const runDomainCheck = async (url: string): Promise<DomainState> => {
    const seq = ++domainSeq.current;
    // Typed without https:// is fine: the lookup (and what is saved) uses the completed address.
    if (!isWebUrl(withHttps(url))) { const idle = { status: 'idle' } as const; setDomainState(idle); return idle; }
    setDomainState({ status: 'checking' });
    try {
      const r = await checkStartupDomainAction(withHttps(url));
      const next = { ...r, url } as DomainState;
      if (seq === domainSeq.current) setDomainState(next);
      return next;
    } catch {
      const idle = { status: 'idle' } as const;
      if (seq === domainSeq.current) setDomainState(idle);
      return idle; // the server checks again on submit
    }
  };
  // Look the company name up as it is typed (debounced; the latest answer wins).
  const nameSeq = useRef(0);
  useEffect(() => {
    if (!isNew || phase !== 'form') return;
    const name = formData.name;
    const seq = ++nameSeq.current;
    if (!canLookUpName(name)) { setNameLookup({ status: 'idle' }); return; }
    setNameLookup((s) => (s.status === 'done' ? s : { status: 'checking' }));
    const t = setTimeout(() => {
      lookUpStartupNameAction(name)
        .then((matches) => { if (seq === nameSeq.current) setNameLookup({ status: 'done', for: name, matches }); })
        .catch(() => { if (seq === nameSeq.current) setNameLookup({ status: 'idle' }); });
    }, 500);
    return () => clearTimeout(t);
  }, [formData.name, isNew, phase]);

  useEffect(() => {
    if (!isNew || phase !== 'form') return;
    const url = formData.websiteUrl;
    const t = setTimeout(() => { runDomainCheck(url); }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.websiteUrl, isNew, phase]);

  // A new startup's form survives a refresh. Saved listings don't need this.
  useEffect(() => {
    // Another person may have used this browser: their unfinished form must never open in this account.
    try { localStorage.removeItem(OLD_SHARED_DRAFT_KEY); } catch { /* storage is off */ }
    if (!isNew || created || !draftKey) { setDraftLoaded(true); return; }
    const draft = localStorage.getItem(draftKey);
    if (draft) {
      try {
        const d = JSON.parse(draft);
        // Merged, because team size isn't in this draft. Founder details from an older draft are ignored.
        // An empty name or website in the draft doesn't wipe the one known from onboarding.
        if (d.formData) setFormData((prev) => ({ ...prev, ...d.formData, name: d.formData.name || prev.name, websiteUrl: d.formData.websiteUrl || prev.websiteUrl, employeeCount: prev.employeeCount }));
        // The uploaded logo is in the draft too: show it again, or the form looks as if it had none.
        if (typeof d.formData?.logoUrl === 'string' && d.formData.logoUrl) setLogoPreview(d.formData.logoUrl);
        if (d.faqs) setFaqs(d.faqs);
        if (d.fundingRounds) setFundingRounds(d.fundingRounds);
        if (d.socialLinks) setSocialLinks(d.socialLinks);
        if (typeof d.step === 'number' && d.step >= 1 && d.step <= STEPS.length) setStep(d.step);
      } catch {
        localStorage.removeItem(draftKey);
      }
    }
    setDraftLoaded(true);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isNew || !draftLoaded || phase !== 'form' || !draftKey) return;
    // Browser storage is readable by anyone using this computer, so the draft holds public company details only:
    // never people's details or team size. Team size is kept in memory alone and is typed again after a refresh.
    const { name, tagline, description, aiUseCase, websiteUrl, linkedinUrl, twitterUrl, foundedYear, headquartersCity, stage, status, logoUrl, category, subSector, aiRole, businessType } = formData;
    const companyDetails = { name, tagline, description, aiUseCase, websiteUrl, linkedinUrl, twitterUrl, foundedYear, headquartersCity, stage, status, logoUrl, category, subSector, aiRole, businessType };
    localStorage.setItem(draftKey, JSON.stringify({ formData: companyDetails, faqs, fundingRounds, socialLinks, step }));
  }, [isNew, formData, faqs, fundingRounds, socialLinks, draftLoaded, step, phase, draftKey]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    
    // Enforce character limits
    if (name === 'tagline' && value.length > taglineCharLimit) {
      return;
    }
    if (name === 'description' && value.length > descriptionCharLimit) {
      return;
    }
    
    setFormData(prev => ({
      ...prev,
      [name]: value,
      // A sub-sector belongs to one sector: choosing another sector starts the second choice again.
      ...(name === 'category' && value !== prev.category && { subSector: '' }),
    }));
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Same list the upload API accepts (SVG is refused there because it can carry scripts).
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      setError(file.type === 'image/svg+xml'
        ? 'SVG logos are not supported. Please upload a PNG or JPG version.'
        : 'Please upload a PNG, JPG, WebP or GIF image.');
      e.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be less than 5MB');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setLogoPreview(reader.result as string);
    };
    reader.readAsDataURL(file);

    try {
      const body = new FormData();
      body.append('file', file);

      const response = await fetch('/api/media/upload', {
        method: 'POST',
        body,
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Show the server's reason (wrong type, too big, signed out...) instead of a generic error.
        setError(typeof data?.error === 'string' ? data.error : 'Failed to upload logo. Please try again.');
        setLogoPreview(formData.logoUrl || '');
        e.target.value = '';
        return;
      }
      setError('');
      setFormData(prev => ({ ...prev, logoUrl: data.url }));
    } catch {
      setError('Failed to upload logo. Check your connection and try again.');
      setLogoPreview(formData.logoUrl || '');
      e.target.value = '';
    }
  };

  /** The payload both submit and save send. */
  const buildPayload = () => {
    const foundersArray = foundersDetails.map(f => f.name.trim()).filter(Boolean);
    return {
      name: formData.name,
      tagline: formData.tagline,
      description: formData.description,
      aiUseCase: formData.aiUseCase,
      websiteUrl: withHttps(formData.websiteUrl),
      linkedinUrl: withHttps(formData.linkedinUrl) || undefined,
      twitterUrl: formData.twitterUrl || undefined,
      foundedYear: Number(formData.foundedYear),
      headquartersCity: formData.headquartersCity || undefined,
      stage: formData.stage as any,
      status: formData.status,
      employeeCount: formData.employeeCount ? parseInt(formData.employeeCount) : undefined,
      founders: foundersArray,
      logoUrl: formData.logoUrl || undefined,
      category: formData.category || undefined,
      // An empty string clears it (the sector changed); nothing is sent when the list could not be read.
      subSector: sectors.length ? formData.subSector : formData.subSector || undefined,
      aiRole: formData.aiRole || undefined,
      businessType: formData.businessType || undefined,
      // Total comes from the funding rounds (same as admin). With no rounds, keep whatever total is already on file.
      totalFundingInr: fundingRounds.length > 0
        ? convertToSaveFormat(fundingRounds).reduce((sum, r) => sum + (r.amountInr || 0), 0)
        : (formData.totalFundingInr ? Math.round(parseFloat(formData.totalFundingInr) * 100) : undefined),
      faqs: faqs.length > 0 ? faqs : undefined,
      fundingRounds: fundingRounds.length > 0 ? convertToSaveFormat(fundingRounds) : undefined,
      foundersData: foundersDetails.filter(f => f.name.trim()).length > 0
        ? foundersDetails.filter(f => f.name.trim())
        : undefined,
      socialLinks: socialLinks.length > 0 ? socialLinks : undefined,
      contactEmail: contactEmail.trim() ? normEmail(contactEmail) : undefined,
      contactEmailProof: contact.proof ?? undefined,
    };
  };

  // Will submitting verify the startup by itself? Yes when its website is on the domain already proven at the gate,
  // or when the confirmed contact email is on the website's own domain (the server applies the same two rules).
  // Then there is no Verify step to show or promise.
  const siteDomain = emailVerificationDomain(withHttps(formData.websiteUrl));
  const autoVerify = isNew && !!siteDomain && (siteDomain === provenDomain || (contactConfirmed && contactEmail.trim().toLowerCase().endsWith(`@${siteDomain}`)));

  const subSectors = sectors.find((s) => s.name === formData.category)?.subs ?? [];

  /** Everything that still blocks a step, in the order the founder sees the fields. */
  const problemsFor = (n: number, domain: DomainState = domainState): string[] => {
    const found: string[] = [];
    if (n === 1) {
      if (formData.name.trim().length < 2) found.push('Add your startup’s name.');
      if (!isWebUrl(withHttps(formData.websiteUrl))) found.push('Add your website, like yourcompany.com');
      if (domain.status === 'listed' || domain.status === 'yours') found.push('This startup is already listed. See the note under Website.');
      if (!formData.logoUrl) found.push(LOGO_MISSING);
      if (!formData.tagline.trim()) found.push('Add a tagline.');
      if (!formData.description.trim()) found.push('Add a description.');
      const aiProblem = aiUseProblem(formData.aiUseCase);
      if (aiProblem) found.push(aiProblem);
    }
    if (n === 2) {
      if (!formData.category) found.push('Choose a sector.');
      if (subSectors.length && !formData.subSector) found.push('Choose a sub-sector.');
      if (!formData.aiRole) found.push('Choose what you build.');
      if (!formData.businessType) found.push('Choose a business model.');
      if (!formData.stage) found.push('Choose a funding stage.');
      const y = Number(formData.foundedYear);
      if (!y || y < 1900 || y > new Date().getFullYear()) found.push('Enter the year you were founded.');
      if (!formData.employeeCount || parseInt(formData.employeeCount) < 1) found.push('Enter your team size.');
      if (!isEmail(contactEmail)) found.push('Add a contact email.');
      if (!contactConfirmed) found.push('Confirm your contact email with the 6-digit code.');
      // Every missing must-have, not just the first. A LinkedIn link typed without https:// counts as complete.
      found.push(...founderMustHaveErrors({ linkedinUrl: withHttps(formData.linkedinUrl), headquarters: formData.headquartersCity }));
    }
    if (n === 3 && !foundersDetails.some(f => f.name.trim())) found.push('Add at least one founder.');
    return found;
  };
  const problemFor = (n: number, domain: DomainState = domainState): string | null => problemsFor(n, domain)[0] ?? null;

  const scrollTop = () => topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const goTo = (n: number) => { setError(''); setStep(n); scrollTop(); };

  const goNext = async () => {
    setError('');
    let domain = domainState;
    // Make sure the duplicate check ran for the website as typed now.
    if (step === 1 && (!('url' in domain) || domain.url !== formData.websiteUrl)) domain = await runDomainCheck(formData.websiteUrl);
    // The logo is the one thing a founder may not have at hand: it doesn't hold them on step 1. Submitting still needs it.
    const problems = problemsFor(step, domain).filter((p) => p !== LOGO_MISSING);
    // Every missing field at once, shown beside the button and announced, so a tap never looks like it did nothing.
    if (problems.length) { setError(problems.join('\n')); setErrorShown((n) => n + 1); return; }
    goTo(step + 1);
  };

  /** The Review step: create the startup, then move to the Verify phase. Safe to tap twice. */
  const submitNew = async () => {
    if (submittingRef.current) return;
    for (let n = 1; n <= 2; n++) {
      const problem = problemsFor(n).find((p) => p !== LOGO_MISSING);
      if (problem) { setError(problem); setStep(n); scrollTop(); return; }
    }
    // The team lives on this same screen: open it when a founder is missing.
    const teamProblem = problemsFor(3)[0];
    if (teamProblem) { setError(teamProblem); setErrorShown((n) => n + 1); showPart('team'); return; }
    // The logo is asked for last, on this same screen (the Review step shows the uploader when it is missing).
    if (!formData.logoUrl) { setError(LOGO_MISSING); setErrorShown((n) => n + 1); scrollTop(); return; }
    submittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const res = await submitStartupAction(buildPayload(), { seconds: Math.round((Date.now() - startedAt.current) / 1000) });
      if (!res.success) {
        if (res.duplicate) {
          setDomainState({ status: 'listed', ...res.duplicate, url: formData.websiteUrl });
          setStep(1);
        }
        setError(res.error || 'Submission failed');
        scrollTop();
        return;
      }
      if (draftKey) localStorage.removeItem(draftKey);
      const info: CreatedStartup = {
        startupId: res.startupId, slug: res.slug, name: res.name, websiteUrl: withHttps(formData.websiteUrl),
        verified: res.verified, workEmailHint: res.workEmailHint,
      };
      setCreatedInfo(info);
      setPhase(res.verified ? 'done' : 'verify');
      // The address now points at this startup's Verify step: a refresh or Back can't reopen the editable form.
      router.replace(`/founder/startups/new?created=${encodeURIComponent(res.startupId)}`, { scroll: false });
      scrollTop();
    } catch (err: any) {
      setError(err?.message || 'Something went wrong. Please try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  // Saving an existing startup (the edit page stays one page).
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (!formData.name || !formData.tagline || !formData.description || !formData.websiteUrl || !formData.category || !formData.businessType || !formData.employeeCount || !formData.foundedYear || !formData.stage || !formData.logoUrl) {
        throw new Error('Please fill in all required fields');
      }
      if (!foundersDetails.some(f => f.name.trim())) {
        throw new Error('Please add at least one founder under Founders Details');
      }
      if (contactEmail.trim() && !contactConfirmed) {
        throw new Error('Confirm the new contact email with the 6-digit code, or change it back.');
      }

      const result = await updateStartupAction(startup.id, buildPayload());
      if (!result.success) throw new Error(result.error || 'Update failed');

      setSaved({ published: result.published ?? [], pending: result.pending ?? [] });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const sectionCls = isNew ? '' : 'border-t border-gray-200 dark:border-gray-800 pt-6';

  const domainNote = domainState.status === 'checking' ? (
    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-gray-500"><Loader2 className="w-3 h-3 animate-spin" aria-hidden /> Checking…</p>
  ) : domainState.status === 'yours' ? (
    <div role="alert" className="mt-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-200">
      You’ve already added <strong>{domainState.name}</strong>.{' '}
      <Link href={`/founder/startups/${domainState.slug}`} className="font-semibold underline">Open it →</Link>
    </div>
  ) : domainState.status === 'listed' ? (
    <div role="alert" className="mt-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-200">
      <strong>{domainState.name}</strong> is already listed on Udyaibase.{' '}
      {domainState.verified && domainState.dnsTakeover
        ? <>It was verified with a work email. If you control the domain’s DNS, <Link href={`/founder/claim/${domainState.id}`} className="font-semibold underline">take it over with a DNS record →</Link></>
        : domainState.verified
        ? <>It’s verified by its founder. Ask them to add you to their team, or <Link href="/founder/support" className="font-semibold underline">contact support</Link>.</>
        : <Link href={`/founder/claim/${domainState.id}`} className="font-semibold underline">Claim it instead →</Link>}
    </div>
  ) : domainState.status === 'free' && isNew ? (
    // The other answer of the lookup: nobody has listed this website, so the founder can carry on.
    <p role="status" className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400"><Check className="w-3.5 h-3.5" aria-hidden /> Not listed yet. You can add it.</p>
  ) : null;

  const contactBlock = (
    <ContactEmailField
      value={contactEmail}
      onChange={setContactEmail}
      confirmedEmail={contact.email}
      onConfirmed={(email, proof) => setContact({ email, proof })}
      autoCheck={isNew}
    />
  );

  const errorBanner = error ? (
    <div ref={errorRef} tabIndex={-1} role="alert" className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
      {error.includes('\n') ? (
        <>
          <p className="text-sm font-semibold text-red-700 dark:text-red-300">Before you continue:</p>
          <ul className="mt-1.5 list-disc pl-5 space-y-0.5 text-sm text-red-700 dark:text-red-300">
            {error.split('\n').map((line) => <li key={line}>{line}</li>)}
          </ul>
        </>
      ) : (
        <p className="text-sm text-red-700 dark:text-red-300">{error}</p>
      )}
    </div>
  ) : null;

  const logoBlock = (
    <>
      {/* Logo Upload */}
      <div>
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Logo <span className="text-red-500">*</span>
          {isNew && <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">You can add it later.</span>}
        </label>
        <div className="flex items-center gap-4">
          {logoPreview ? (
            <div className="relative w-20 h-20 rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
              <Image src={logoPreview} alt="Logo preview" width={80} height={80} unoptimized className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => {
                  setLogoPreview('');
                  setFormData(prev => ({ ...prev, logoUrl: '' }));
                }}
                className="absolute top-1 right-1 p-1 bg-red-500 rounded-full text-white hover:bg-red-600"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <label className="w-20 h-20 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-lg flex items-center justify-center cursor-pointer hover:border-gray-500 transition-colors">
              <Upload className="w-6 h-6 text-gray-400" />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </label>
          )}
          <div className="text-sm text-gray-600 dark:text-gray-400">
            <p>Upload your startup logo</p>
            <p className="text-xs">PNG, JPG up to 5MB</p>
          </div>
        </div>
      </div>
    </>
  );
  const nameNote = nameLookup.status === 'checking' ? (
    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-gray-500"><Loader2 className="w-3 h-3 animate-spin" aria-hidden /> Checking…</p>
  ) : nameLookup.status === 'done' && nameLookup.matches.length === 0 ? (
    <p role="status" className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400"><Check className="w-3.5 h-3.5" aria-hidden /> No startup with this name yet.</p>
  ) : nameLookup.status === 'done' ? (
    // Found by name: show them, so a founder whose company is already here claims it instead of adding it twice.
    <div role="status" className="mt-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-3">
      <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">Already on Udyaibase?</p>
      <ul className="mt-2 divide-y divide-amber-200/70 dark:divide-amber-800/60">
        {nameLookup.matches.map((m) => (
          <li key={m.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="min-w-0">
              <a href={`/startups/${m.slug}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-gray-900 dark:text-white hover:underline">{m.name}</a>
              <span className="block truncate text-xs text-gray-600 dark:text-gray-400">{[m.domain, m.city].filter(Boolean).join(' · ') || 'Listed startup'}</span>
            </span>
            {m.mine
              ? <Link href={`/founder/startups/${m.slug}`} className="shrink-0 font-semibold text-amber-900 dark:text-amber-200 underline">Open it</Link>
              : m.verified
              ? <span className="shrink-0 text-xs text-gray-600 dark:text-gray-400">Verified by its founder</span>
              : <Link href={`/founder/claim/${m.id}`} className="shrink-0 font-semibold text-amber-900 dark:text-amber-200 underline">This is mine</Link>}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">Not yours? Carry on.</p>
    </div>
  ) : null;

  const nameBlock = (
    <>
      {/* Company Name */}
      <div>
        <label htmlFor="name" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Company name <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          id="name"
          name="name"
          value={formData.name}
          onChange={handleChange}
          required
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          placeholder={isNew ? 'Search your company name' : 'e.g. OpenAI'}
          autoComplete="organization"
        />
        {isNew && nameNote}
      </div>
    </>
  );
  const taglineBlock = (
    <>
      {/* Tagline */}
      <div>
        <label htmlFor="tagline" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Tagline <span className="text-red-500">*</span>
        </label>
        <input
          type="text"
          id="tagline"
          name="tagline"
          value={formData.tagline}
          onChange={handleChange}
          required
          maxLength={taglineCharLimit}
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          placeholder="A short, catchy description"
        />
        <div className="flex justify-between items-center mt-1">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            One short line.
          </p>
          <p className={`text-xs font-medium ${
            taglineCharsRemaining < 10 ? 'text-orange-600 dark:text-orange-400' : 'text-gray-500 dark:text-gray-400'
          }`}>
            {formData.tagline.length} / {taglineCharLimit}
          </p>
        </div>
      </div>
    </>
  );
  // Asked of every new startup and every one still in review; a live startup may add it any time.
  const aiRequired = isNew || !startup.isApproved;
  const descriptionBlock = (
    <>
      {/* Description */}
      <div>
        <label htmlFor="description" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Description <span className="text-red-500">*</span>
        </label>
        <textarea
          id="description"
          name="description"
          value={formData.description}
          onChange={handleChange}
          required
          rows={6}
          maxLength={descriptionCharLimit}
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300 resize-none"
          placeholder="Describe your startup, what problem it solves, and what makes it unique..."
        />
        <div className="flex justify-between items-center mt-1">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            What you do and who it’s for.
          </p>
          <p className={`text-xs font-medium ${
            descriptionCharsRemaining < 50 ? 'text-orange-600 dark:text-orange-400' : 'text-gray-500 dark:text-gray-400'
          }`}>
            {formData.description.length} / {descriptionCharLimit}
          </p>
        </div>
      </div>

      {/* How the product uses AI: for our reviewers */}
      <div>
        <label htmlFor="aiUseCase" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          How does your product use AI?{aiRequired && <span className="text-red-500"> *</span>}
        </label>
        <textarea
          id="aiUseCase"
          name="aiUseCase"
          value={formData.aiUseCase}
          onChange={handleChange}
          required={aiRequired}
          minLength={AI_USE_MIN}
          maxLength={AI_USE_MAX}
          rows={3}
          aria-describedby="aiUseCase-help"
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:ring-2 focus:ring-brand focus:border-transparent"
          placeholder="For example: our product reads medical scans with our own vision model and flags likely fractures for the radiologist."
        />
        <p id="aiUseCase-help" className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Only our review team sees this. {formData.aiUseCase.length} / {AI_USE_MAX}
        </p>
      </div>
    </>
  );
  const categoryBlock = (
    <>
      {/* Category/Sector */}
      <div>
        <label htmlFor="category" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Sector <span className="text-red-500">*</span>
        </label>
        <select
          id="category"
          name="category"
          value={formData.category}
          onChange={handleChange}
          required
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
        >
          <option value="">Select a sector</option>
          {withCurrent(startupCategories, formData.category).map(category => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          The market you mainly sell to.
        </p>
      </div>
      {subSectors.length > 0 && (
        <div>
          <label htmlFor="subSector" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Sub-sector {isNew && <span className="text-red-500">*</span>}
          </label>
          <select id="subSector" name="subSector" value={formData.subSector} onChange={handleChange} required={isNew}
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300">
            <option value="">Select a sub-sector</option>
            {subSectors.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Pick the closest one.</p>
        </div>
      )}
      <div>
        <label htmlFor="aiRole" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          What do you build? {isNew && <span className="text-red-500">*</span>}
        </label>
        <select id="aiRole" name="aiRole" value={formData.aiRole} onChange={handleChange} required={isNew}
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300">
          <option value="">Select one</option>
          {AI_ROLES.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
        </select>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          {AI_ROLES.find((r) => r.slug === formData.aiRole)?.about ?? 'People can filter the list by this.'}
        </p>
      </div>
    </>
  );
  const businessBlock = (
    <>
      {/* Business Type */}
      <div>
        <label htmlFor="businessType" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Business Model <span className="text-red-500">*</span>
        </label>
        <select
          id="businessType"
          name="businessType"
          value={formData.businessType}
          onChange={handleChange}
          required
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
        >
          <option value="">Select business model</option>
          {withCurrent(businessTypesOptions, formData.businessType).map(type => (
            <option key={type} value={type}>
              {type}
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
          Who you sell to.
        </p>
      </div>
    </>
  );
  const websiteBlock = (
    <>
      {/* Website URL */}
      <div>
        <label htmlFor="websiteUrl" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Website URL <span className="text-red-500">*</span>
        </label>
        <input
          type="url"
          id="websiteUrl"
          name="websiteUrl"
          value={formData.websiteUrl}
          onChange={handleChange}
          // "acme.ai" is completed to a full address on leaving the field, so the founder sees what is saved.
          onBlur={() => setFormData((f) => (f.websiteUrl.trim() && withHttps(f.websiteUrl) !== f.websiteUrl ? { ...f, websiteUrl: withHttps(f.websiteUrl) } : f))}
          required
          className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          placeholder="yourcompany.com"
        />
        {startup.isVerified && hostOf(formData.websiteUrl) !== hostOf(startup.websiteUrl) && (
          <p role="status" className="text-sm text-amber-700 dark:text-amber-400 mt-1.5">
            A new website domain goes to our team first. Once approved, your Verified badge is removed until you verify the new domain.
          </p>
        )}
        {isNew && domainNote}
      </div>
    </>
  );
  const socialBlock = (
    <>
      {/* Social Links */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label htmlFor="linkedinUrl" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            LinkedIn URL <span className="text-red-500">*</span>
          </label>
          <input
            type="url"
            id="linkedinUrl"
            name="linkedinUrl"
            value={formData.linkedinUrl}
            onChange={handleChange}
            // "linkedin.com/company/x" is completed to a full link on leaving the field, so the founder sees what is saved.
            onBlur={() => setFormData((f) => (f.linkedinUrl.trim() && withHttps(f.linkedinUrl) !== f.linkedinUrl ? { ...f, linkedinUrl: withHttps(f.linkedinUrl) } : f))}
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
            placeholder="linkedin.com/company/name"
            required
          />
        </div>

        <div>
          <label htmlFor="twitterUrl" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Twitter/X URL
          </label>
          <input
            type="url"
            id="twitterUrl"
            name="twitterUrl"
            value={formData.twitterUrl}
            onChange={handleChange}
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
            placeholder="https://twitter.com/..."
          />
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 -mx-4 sm:mx-0 rounded-none sm:rounded-2xl border-y sm:border border-gray-200 dark:border-gray-800 px-4 py-5 sm:p-6">
        <SocialLinksManager links={socialLinks} onChange={setSocialLinks} />
      </div>
    </>
  );
  const detailsBlock = (
    <>
      {/* Company Details */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label htmlFor="foundedYear" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Founded Year <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            id="foundedYear"
            name="foundedYear"
            value={formData.foundedYear}
            onChange={handleChange}
            min="1900"
            max={new Date().getFullYear()}
            placeholder={`e.g. ${new Date().getFullYear() - 2}`}
            required
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          />
        </div>

        <div>
          <label htmlFor="stage" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Funding Stage <span className="text-red-500">*</span>
          </label>
          <select
            id="stage"
            name="stage"
            value={formData.stage ?? ''}
            onChange={handleChange}
            required
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          >
            {isNew && <option value="">Choose stage</option>}
            {STARTUP_STAGES.map(stage => (
              <option key={stage} value={stage}>
                {stageLabel(stage)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="status" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Company Status <span className="text-red-500">*</span>
          </label>
          <select
            id="status"
            name="status"
            value={formData.status}
            onChange={handleChange}
            required
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
          >
            <option value="ACTIVE">Active</option>
            <option value="PUBLIC">Public</option>
            <option value="ACQUIRED">Acquired</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>

        <div>
          <label htmlFor="employeeCount" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
            Team Size <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            id="employeeCount"
            name="employeeCount"
            value={formData.employeeCount}
            onChange={handleChange}
            min="1"
            required
            className="w-full min-h-[44px] px-3.5 py-2 border border-gray-300 dark:border-gray-700 rounded-[10px] bg-white dark:bg-gray-950 text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300"
            placeholder="e.g. 10"
          />
        </div>
      </div>
    </>
  );
  const hqBlock = (
    <>
      <div>
        <label htmlFor="headquartersCity" className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
          Headquarters <span className="text-red-500">*</span>
        </label>
        <CityCombobox
          id="headquartersCity"
          name="headquartersCity"
          value={formData.headquartersCity}
          onChange={(val) => setFormData(prev => ({ ...prev, headquartersCity: val }))}
          placeholder="Search and select city (e.g. Bengaluru)"
        />
      </div>
    </>
  );
  const teamBlock = (
    <>
      {/* Founders Details Section */}
      <div className={sectionCls}>
        <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">Only add people who’ve agreed to be listed.</p>
        <FoundersDetailsManager founders={foundersDetails} onChange={setFoundersDetails} maxFounders={5} />
      </div>
    </>
  );
  const fundingBlock = (
    <>
      {/* Funding Rounds Section */}
      <div className={sectionCls}>
        <FundingRoundsManager rounds={fundingRounds} onChange={setFundingRounds} maxRounds={10} />
      </div>
    </>
  );
  const faqsBlock = (
    <>
      {/* FAQs Section */}
      <div className={sectionCls}>
        <FAQManager faqs={faqs} onChange={setFaqs} maxFaqs={10} />
      </div>
    </>
  );

  if (!isNew) {
    return (
      // noValidate: instead of the browser's one-field-at-a-time bubble, every problem is listed at the top (FormProblems).
      <form noValidate onSubmit={(e) => {
        const form = e.currentTarget;
        if (!formProblems.check(form)) { e.preventDefault(); return; }
        // Required parts that aren't plain fields (a button group, an upload, a list).
        const missing = !formData.logoUrl ? 'Upload your logo.' : !formData.stage ? 'Choose a funding stage.' : !foundersDetails.some((f) => f.name.trim()) ? 'Add at least one founder.' : founderMustHaveErrors({ linkedinUrl: withHttps(formData.linkedinUrl), headquarters: formData.headquartersCity })[0];
        if (missing) { e.preventDefault(); setError(missing); form.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        handleSubmit(e);
      }} className="bg-white dark:bg-gray-900 -mx-4 sm:mx-0 rounded-none sm:rounded-2xl border-y sm:border border-gray-200 dark:border-gray-800 px-4 py-5 sm:p-6 space-y-6">
        {/* The form is long: jump straight to a part of it. */}
        <SectionLinks label="Parts of this form" sections={EDIT_SECTIONS} />
        {saved && (
          <StatusNote tone={saved.pending.length ? 'waiting' : 'success'} title={saved.pending.length ? 'Saved. Some changes are waiting for our team.' : 'Saved'}>
            {saved.published.length > 0 && `Live now: ${saved.published.join(', ')}. `}
            {saved.pending.length > 0 && `Waiting for review: ${saved.pending.join(', ')}. Your listing shows the current version until then.`}
            {saved.published.length === 0 && saved.pending.length === 0 && 'Nothing had changed.'}
          </StatusNote>
        )}
        {errorBanner}
        <FormProblemList problems={formProblems.problems} onJump={formProblems.jumpTo} />
        <div id="startup-basics" className="space-y-6 scroll-mt-4">
          {logoBlock}
          {nameBlock}
          {taglineBlock}
          {descriptionBlock}
          {categoryBlock}
          {businessBlock}
        </div>
        <div id="startup-links" className="space-y-6 scroll-mt-4">
          {websiteBlock}
          {socialBlock}
        </div>
        <div id="startup-details" className="space-y-6 scroll-mt-4">
          {detailsBlock}
          {hqBlock}
          {contactBlock}
        </div>
        <div id="startup-team" className="scroll-mt-4">{teamBlock}</div>
        <div id="startup-funding" className="scroll-mt-4">{fundingBlock}</div>
        <div id="startup-faqs" className="scroll-mt-4">{faqsBlock}</div>
      {/* Submit Button */}
      {/* Phones: full-width buttons, Save on top; bigger screens: side by side on the right. */}
      <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-4 pt-4 border-t border-gray-200 dark:border-gray-800">
        <button
          type="button"
          onClick={() => router.back()}
          className="w-full sm:w-auto min-h-[44px] px-6 py-2 border border-gray-300 dark:border-gray-700 rounded-lg text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          // Only while saving. It used to stay greyed out, with no reason given, until every required field was filled;
          // now a tap lists what's missing.
          disabled={loading}
          className="w-full sm:w-auto min-h-[44px] justify-center px-6 py-2 bg-brand hover:bg-brand-600 active:bg-brand-700 text-white font-semibold rounded-[10px] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? (isNew ? 'Submitting...' : 'Saving...') : isNew ? 'Submit startup' : 'Save changes'}
        </button>
      </div>
      </form>
    );
  }

  // ----- New startup: Verify phase and finish screen -----
  if (phase !== 'form' && createdInfo) {
    const verified = phase === 'done' && createdInfo.verified;
    return (
      <div ref={topRef} className="space-y-4 scroll-mt-24">
        {/* Already verified: nothing is left to do, so no progress bar with a "Verify" step, just the result. */}
        {!verified && <PhaseBar phase="verify" />}
        {phase === 'verify' ? (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-green-700 dark:text-green-400 mb-1">Submitted · one last step</p>
            <h2 className="text-xl sm:text-2xl font-bold font-sora text-gray-900 dark:text-white">Verify you own {createdInfo.name}</h2>
            <ul className="mt-3 mb-5 space-y-2 text-sm text-gray-700 dark:text-gray-300">
              <li className="flex gap-2"><BadgeCheck className="w-4 h-4 mt-0.5 shrink-0 text-gray-500" aria-hidden /> A blue verified tick on your listing</li>
              <li className="flex gap-2"><Clock className="w-4 h-4 mt-0.5 shrink-0 text-gray-500" aria-hidden /> Verified startups are reviewed first</li>
              <li className="flex gap-2"><ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-gray-500" aria-hidden /> Nobody else can claim or edit it</li>
            </ul>
            <StartupDomainVerify
              startupId={createdInfo.startupId}
              startupName={createdInfo.name}
              websiteUrl={createdInfo.websiteUrl}
              workEmailHint={createdInfo.workEmailHint}
              onVerified={() => { setCreatedInfo({ ...createdInfo, verified: true }); setPhase('done'); scrollTop(); router.refresh(); }}
            />
            <div className="mt-6 pt-4 border-t border-gray-100 dark:border-gray-800 text-center">
              <button type="button" onClick={() => { setPhase('done'); scrollTop(); }} className="text-sm font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white underline underline-offset-2">
                I’ll verify later
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 sm:p-8 text-center">
            <div className={`mx-auto mb-4 w-14 h-14 rounded-full flex items-center justify-center ${verified ? 'bg-green-100 dark:bg-green-900/30' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
              {verified ? <BadgeCheck className="w-7 h-7 text-green-600" aria-hidden /> : <Clock className="w-7 h-7 text-amber-600" aria-hidden />}
            </div>
            <h2 className="text-xl font-bold font-sora text-gray-900 dark:text-white mb-2">
              {verified ? `${createdInfo.name} is submitted and verified` : `${createdInfo.name} is submitted`}
            </h2>
            {verified ? (
              <>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">We’ll review it, usually within 2–3 business days, and email you when it’s live.</p>
                {/* What the founder can do now, so the wait for review is not a dead end. */}
                <div className="mb-6 text-left">
                  <p className="mb-2 text-sm font-semibold text-gray-900 dark:text-white">While you wait</p>
                  <ul className="grid gap-2 sm:grid-cols-3">
                    {NEXT_STEPS.map((n) => (
                      <li key={n.href}>
                        <Link href={n.href} className="flex h-full flex-col gap-1 rounded-xl border border-gray-200 dark:border-gray-800 p-3 hover:border-gray-900 dark:hover:border-white transition-colors">
                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-900 dark:text-white"><n.icon className="w-4 h-4 shrink-0" aria-hidden /> {n.title}</span>
                          <span className="text-xs text-gray-600 dark:text-gray-400">{n.text}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <>
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300 mb-3">Not verified yet</p>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-6">Our team will review it and email you once it’s live. Verify your domain any time to get the blue tick and a faster review.</p>
              </>
            )}
            <div className="flex flex-col sm:flex-row gap-2 justify-center">
              {!verified && (
                <button type="button" onClick={() => { setPhase('verify'); scrollTop(); }} className="btn-brand h-11 px-6">Verify now</button>
              )}
              <button type="button" onClick={() => { if (focused) window.location.assign('/founder/dashboard'); else router.push('/founder/startups'); }} className={`h-11 px-6 rounded-lg font-semibold text-sm ${verified ? 'bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900' : 'border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'}`}>
                {focused ? 'Go to your dashboard' : 'Go to My startups'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----- New startup: the three steps -----
  const reviewRows: { step: number; part?: 'team' | 'extras'; label: string; value: React.ReactNode }[] = [
    { step: 1, label: 'Name', value: formData.name },
    { step: 1, label: 'Website', value: formData.websiteUrl },
    { step: 1, label: 'Tagline', value: formData.tagline },
    { step: 1, label: 'Description', value: <span className="line-clamp-3 whitespace-pre-line">{formData.description}</span> },
    { step: 2, label: 'Sector', value: [[formData.category, subSectors.find((s) => s.slug === formData.subSector)?.name].filter(Boolean).join(' › '), aiRoleName(formData.aiRole), formData.businessType].filter(Boolean).join(' · ') },
    { step: 1, label: 'Logo', value: formData.logoUrl ? 'Added' : <span className="font-semibold text-red-700 dark:text-red-400">Not added</span> },
    { step: 2, label: 'Stage', value: `${formData.stage ? stageLabel(formData.stage) : '—'} · ${STATUS_LABELS[formData.status] ?? formData.status} · founded ${formData.foundedYear || '—'}` },
    { step: 2, label: 'Team size', value: formData.employeeCount },
    { step: 2, label: 'Headquarters', value: formData.headquartersCity || '—' },
    { step: 2, label: 'Contact email', value: <>{contactEmail} <span className="text-xs text-gray-500">(private)</span></> },
    { step: 3, part: 'team' as const, label: 'Founders', value: foundersDetails.filter(f => f.name.trim()).map(f => f.name.trim()).join(', ') || '—' },
    { step: 3, part: 'extras' as const, label: 'Funding rounds', value: fundingRounds.length ? `${fundingRounds.length} round${fundingRounds.length === 1 ? '' : 's'}` : 'None added' },
    { step: 3, part: 'extras' as const, label: 'FAQs', value: faqs.length ? `${faqs.length}` : 'None added' },
  ];

  return (
    <div ref={topRef} className="scroll-mt-24">
      <div className="max-w-3xl mx-auto">
      <PhaseBar phase="form" step={step} onStep={(n) => { if (n < step) goTo(n); }} noVerify={autoVerify} />

      <div className="mt-5 bg-white dark:bg-gray-900 rounded-[14px] border border-gray-200 dark:border-gray-800 p-5 sm:p-8 space-y-6">
        <div>
          <p className="text-[13px] font-medium text-gray-500 dark:text-gray-400">Step {step} of {STEPS.length}</p>
          <h2 className="mt-0.5 text-xl sm:text-[22px] font-bold font-sora text-gray-900 dark:text-white">{STEPS[step - 1].title}</h2>
          <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{autoVerify && step === 3 ? 'Check, then submit.' : STEPS[step - 1].hint}</p>
        </div>


        {step === 1 && (
          <>
            {/* Name first, then website: both are looked up, so a duplicate is caught before any typing is wasted. */}
            {nameBlock}
            {websiteBlock}
            {logoBlock}
            {taglineBlock}
            {descriptionBlock}
          </>
        )}
        {step === 2 && (
          <>
            {categoryBlock}
            {businessBlock}
            {detailsBlock}
            {hqBlock}
            {contactBlock}
            {socialBlock}
          </>
        )}
        {step === 3 && !formData.logoUrl && (
          // The one thing still missing can be added here, with no trip back to step 1.
          <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-4">
            <p className="mb-3 text-sm font-semibold text-amber-900 dark:text-amber-200">Add your logo to submit.</p>
            {logoBlock}
          </div>
        )}
        {step === 3 && (
          <dl className="divide-y divide-gray-100 dark:divide-gray-800 rounded-lg border border-gray-200 dark:border-gray-800">
            {logoPreview && (
              <div className="flex items-center gap-3 p-3">
                <Image src={logoPreview} alt="" width={40} height={40} unoptimized className="w-10 h-10 rounded-lg object-cover border border-gray-200 dark:border-gray-700" />
                <span className="font-semibold text-gray-900 dark:text-white">{formData.name}</span>
              </div>
            )}
            {reviewRows.map((r) => (
              <div key={r.label} className="grid grid-cols-[6.5rem_1fr_auto] sm:grid-cols-[9rem_1fr_auto] gap-2 items-start p-3 text-sm">
                <dt className="text-gray-500 dark:text-gray-400">{r.label}</dt>
                <dd className="text-gray-900 dark:text-white min-w-0 break-words">{r.value}</dd>
                <button type="button" onClick={() => (r.part ? showPart(r.part) : goTo(r.step))} className="inline-flex items-center justify-center gap-1 -my-2 -mr-2 min-h-[40px] min-w-[40px] sm:min-w-0 sm:px-1 text-xs font-semibold text-gray-700 dark:text-gray-300 hover:underline" aria-label={`Edit ${r.label}`}>
                  <Pencil className="w-3.5 h-3.5 sm:w-3 sm:h-3" aria-hidden /> <span className="hidden sm:inline">Edit</span>
                </button>
              </div>
            ))}
          </dl>
        )}
        {step === 3 && (
          <div className="space-y-3">
            {([
              ['team', 'Team', `${foundersDetails.filter((f) => f.name.trim()).length} founder${foundersDetails.filter((f) => f.name.trim()).length === 1 ? '' : 's'} added`, teamBlock],
              ['extras', 'Funding and FAQs', 'Optional', <>{fundingBlock}<div className="border-t border-gray-200 dark:border-gray-800 pt-6 mt-6">{faqsBlock}</div></>],
            ] as const).map(([key, title, note, body]) => (
              <details key={key} id={`startup-part-${key}`} open={openPart === key} onToggle={(e) => { const on = (e.currentTarget as HTMLDetailsElement).open; setOpenPart((cur) => (on ? key : cur === key ? null : cur)); }}
                className="scroll-mt-24 rounded-lg border border-gray-200 dark:border-gray-800">
                <summary className="flex cursor-pointer items-center justify-between gap-3 p-3 text-sm">
                  <span className="shrink-0 font-semibold text-gray-900 dark:text-white">{title}</span>
                  <span className="min-w-0 truncate text-xs text-gray-600 dark:text-gray-400">{note}</span>
                </summary>
                <div className="border-t border-gray-200 dark:border-gray-800 p-3 sm:p-4">{body}</div>
              </details>
            ))}
          </div>
        )}
      </div>

      {/* Back / Continue: an ordinary row at the end of the step, so people see every field before moving on. */}
      <div className="mt-5 mb-2">
        {errorBanner && <div className="mb-3">{errorBanner}</div>}
        <div className="flex items-center gap-2">
          {step > 1 ? (
            <button type="button" onClick={() => goTo(step - 1)} disabled={loading} className="h-11 px-4 inline-flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 text-sm font-semibold text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50">
              <ArrowLeft className="w-4 h-4" aria-hidden /> Back
            </button>
          ) : (
            focused ? <span /> : <button type="button" onClick={() => router.back()} className="h-11 px-4 rounded-lg text-sm font-semibold text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">Cancel</button>
          )}
          <div className="flex-1" />
          {step < STEPS.length ? (
            <button type="button" onClick={goNext} disabled={domainState.status === 'checking' && step === 1} className="h-11 px-5 inline-flex items-center gap-1.5 rounded-[10px] bg-brand hover:bg-brand-600 active:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">
              Continue <ArrowRight className="w-4 h-4" aria-hidden />
            </button>
          ) : (
            <button type="button" onClick={submitNew} disabled={loading} aria-busy={loading} className="h-11 px-5 inline-flex items-center gap-1.5 rounded-[10px] bg-brand hover:bg-brand-600 active:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : <Check className="w-4 h-4" aria-hidden />}
              {loading ? 'Submitting…' : autoVerify ? 'Submit startup' : 'Submit & verify'}
            </button>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}

/** Two phases: "Add startup" (5 steps) then "Verify". Earlier steps can be tapped to go back. */
function PhaseBar({ phase, step = 1, onStep, noVerify = false }: { phase: 'form' | 'verify' | 'done'; step?: number; onStep?: (n: number) => void; /** The startup will be verified on submit: there is no Verify step to show. */ noVerify?: boolean }) {
  const formDone = phase !== 'form';
  return (
    <nav aria-label="Progress" className="flex items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-semibold mb-1.5 text-gray-900 dark:text-white`}>
          {formDone ? 'Startup added' : `Add startup · ${STEPS[step - 1].title}`}
        </p>
        <ol className="flex gap-1">
          {STEPS.map((s, i) => {
            const n = i + 1;
            const done = formDone || n < step;
            const current = !formDone && n === step;
            return (
              <li key={s.title} className="flex-1">
                <button
                  type="button"
                  onClick={() => onStep?.(n)}
                  disabled={formDone || n >= step}
                  aria-current={current ? 'step' : undefined}
                  aria-label={`Step ${n}: ${s.title}${done ? ' (done)' : ''}`}
                  className={`block w-full h-1.5 rounded-full transition-colors ${done || current ? 'bg-gray-900 dark:bg-white' : 'bg-gray-200 dark:bg-gray-700'} disabled:cursor-default`}
                />
              </li>
            );
          })}
        </ol>
      </div>
      {!noVerify && (
        <>
      <span aria-hidden className="text-gray-300 dark:text-gray-600">→</span>
      <div className="w-20 sm:w-28 shrink-0">
        <p className={`text-xs font-semibold mb-1.5 ${phase === 'form' ? 'text-gray-400' : 'text-gray-900 dark:text-white'}`}>Verify</p>
        <div className={`h-1.5 rounded-full ${phase === 'form' ? 'bg-gray-200 dark:bg-gray-700' : 'bg-gray-900 dark:bg-white'}`} />
      </div>
        </>
      )}
    </nav>
  );
}
