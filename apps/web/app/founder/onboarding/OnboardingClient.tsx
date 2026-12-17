'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { Loader2, User } from 'lucide-react';
import { completeOnboardingAction } from './actions';
import { cleanSocialLink } from '@/lib/security/profile-links';

interface FounderUser {
  id: string;
  email: string;
  name: string;
  company: string | null;
  companyDomain: string | null;
  role: string | null;
  phone: string | null;
  linkedin: string | null;
  twitter: string | null;
  website: string | null;
  previousCompany: string | null;
  bio: string | null;
  avatar: string | null;
  onboardingStep: number;
}

type Form = {
  name: string; company: string; role: string; roleOther: string; previousCompany: string; phone: string;
  linkedin: string; twitter: string; website: string; bio: string; avatar: string;
};
type Errors = Partial<Record<keyof Form | 'form', string>>;

const ROLES = ['Founder', 'Co-founder', 'CEO', 'CTO', 'Product lead', 'Marketing lead'];
/** The older draft, shared by everyone who used this browser (it held a name and phone number). Deleted on arrival. */
const OLD_SHARED_DRAFT_KEY = 'founder_onboarding_draft_v2';

const input = 'w-full min-h-[44px] px-3.5 rounded-[10px] border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-950 text-[15px] text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/15 dark:focus:ring-white/20 focus:border-gray-900 dark:focus:border-gray-300';
const label = 'block text-sm font-medium text-gray-900 dark:text-gray-100';
const hint = 'text-[13px] text-gray-600 dark:text-gray-400';
const optional = <span className="ml-1.5 text-[12px] font-normal text-gray-500 dark:text-gray-400">Optional</span>;

/** "linkedin.com/in/x" → "https://linkedin.com/in/x"; blank stays blank. */

export default function OnboardingClient({ user, returnTo }: { user: FounderUser; returnTo?: string }) {
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const knownRole = !user.role || ROLES.includes(user.role);
  const [form, setForm] = useState<Form>({
    name: user.name || '', company: user.company || '', role: knownRole ? user.role || '' : 'Other', roleOther: knownRole ? '' : user.role || '',
    previousCompany: user.previousCompany || '', phone: user.phone || '', linkedin: user.linkedin || '', twitter: user.twitter || '',
    website: user.website || '', bio: user.bio || '', avatar: user.avatar || '',
  });
  // Kept for this account only: the next person on this browser must not see another person's details.
  const DRAFT_KEY = `founder_onboarding_draft:${user.id}`;
  const loaded = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Keep an unfinished profile across reloads (this browser only).
  useEffect(() => {
    try {
      localStorage.removeItem(OLD_SHARED_DRAFT_KEY);
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) setForm((f) => ({ ...f, ...JSON.parse(saved) }));
    } catch { /* storage unavailable */ }
    loaded.current = true;
  }, [DRAFT_KEY]);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(form)); } catch { /* storage unavailable */ }
  }, [form, DRAFT_KEY]);
  useEffect(() => { headingRef.current?.focus(); }, []);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined, form: undefined })); };
  const role = form.role === 'Other' ? form.roleOther.trim() : form.role;

  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setErrors((x) => ({ ...x, avatar: 'Use a JPG, PNG or WebP image.' })); return; }
    if (file.size > 5 * 1024 * 1024) { setErrors((x) => ({ ...x, avatar: 'Use an image under 5 MB.' })); return; }
    setUploading(true);
    try {
      const data = new FormData();
      data.append('file', file);
      const res = await fetch('/api/media/upload', { method: 'POST', body: data });
      const result = await res.json().catch(() => ({}));
      if (!res.ok || !result.url) throw new Error(result.error || 'Upload failed');
      set('avatar', result.url);
    } catch (err) {
      setErrors((x) => ({ ...x, avatar: err instanceof Error && err.message !== 'Upload failed' ? err.message : 'Couldn’t upload that photo. Try again.' }));
    } finally {
      setUploading(false);
    }
  }

  function checkStep1(): boolean {
    const e: Errors = {};
    if (form.name.trim().length < 2) e.name = 'Enter your full name.';
    if (!role) e.role = form.role === 'Other' ? 'Type your role.' : 'Choose your role.';
    if (form.company.trim().length < 2) e.company = 'Enter your startup’s name.';
    const linkedin = cleanSocialLink('linkedin', form.linkedin);
    if (!linkedin.ok) e.linkedin = linkedin.error;
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function finish() {
    if (!checkStep1()) return;
    setSaving(true);
    // Only what this screen asks for is sent: a bio, links or phone saved earlier are left as they are.
    const result = await completeOnboardingAction({
      name: form.name.trim(), company: form.company.trim(), role, avatar: form.avatar || undefined,
      // LinkedIn goes as typed: the server accepts a full link or a bare user name.
      linkedin: form.linkedin.trim(),
    }).catch(() => ({ success: false as const, error: 'You seem to be offline. Try again.' }));
    if (!result.success) {
      // A problem with one link is shown at that field.
      const field = 'field' in result ? result.field : undefined;
      setErrors(field ? { [field]: result.error } : { form: result.error || 'Couldn’t save your profile. Try again.' });
      setSaving(false);
      return;
    }
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
    // A full page load, not an in-app move: onboarding is shown without the portal's menu and header, and an in-app
    // move keeps that bare frame, so the next page would open with no menu until a refresh.
    window.location.assign(returnTo || '/founder/dashboard?welcome=true');
  }

  const field = (k: keyof Form) => ({ 'aria-invalid': !!errors[k] || undefined, 'aria-describedby': errors[k] ? `ob-${k}-error` : undefined });
  const err = (k: keyof Form) => errors[k] && <p id={`ob-${k}-error`} className="text-[13px] text-red-700 dark:text-red-400">{errors[k]}</p>;

  return (
    <div className="min-h-[100dvh] bg-[#F7F7F8] dark:bg-gray-950 font-jakarta">
      {/* No header or menu here on purpose: the only thing to do on this screen is finish the profile. */}

      <main className="mx-auto max-w-[640px] px-4 py-10 sm:py-16">
        <div className="mb-6 space-y-3">
          <h1 ref={headingRef} tabIndex={-1} className="font-sora font-bold text-2xl sm:text-[28px] leading-tight text-gray-900 dark:text-white focus:outline-none">
            Your profile
          </h1>
          <p className="text-[15px] text-gray-600 dark:text-gray-400 max-w-[52ch]">
            Shown next to your startup. You can add a bio and more later.
          </p>
        </div>

        <form
          noValidate
          onSubmit={(e) => { e.preventDefault(); void finish(); }}
          className="rounded-[14px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 sm:p-7 space-y-5"
        >
          {errors.form && <p role="alert" className="rounded-[10px] border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-[14px] text-red-800 dark:text-red-300">{errors.form}</p>}

          {(
            <>
              <div className="flex items-center gap-4">
                <div className="relative w-16 h-16 shrink-0 rounded-full overflow-hidden border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
                  {form.avatar
                    ? <Image src={form.avatar} referrerPolicy="no-referrer" alt="Your profile photo" width={64} height={64} unoptimized className="w-full h-full object-cover" />
                    : <User className="w-7 h-7 text-gray-400" aria-hidden />}
                  {uploading && <span className="absolute inset-0 bg-black/40 flex items-center justify-center"><Loader2 className="w-5 h-5 text-white animate-spin" aria-label="Uploading" /></span>}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="ob-avatar" className="inline-flex items-center min-h-[36px] px-3 rounded-[8px] border border-gray-300 dark:border-gray-700 text-[13px] font-semibold text-gray-900 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer focus-within:ring-2 focus-within:ring-gray-900/15">
                      {form.avatar ? 'Change photo' : 'Upload photo'}
                      <input id="ob-avatar" type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadAvatar} className="sr-only" />
                    </label>
                    {form.avatar && <button type="button" onClick={() => set('avatar', '')} className="min-h-[36px] px-2 text-[13px] font-semibold text-gray-600 dark:text-gray-400 hover:underline">Remove</button>}
                  </div>
                  <p className={hint}>Optional. JPG or PNG, up to 5 MB.</p>
                  {err('avatar')}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-name" className={label}>Full name</label>
                <input id="ob-name" value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="name" maxLength={100} placeholder="e.g. Priya Sharma" className={input} {...field('name')} />
                {err('name')}
              </div>

              <div className="grid gap-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor="ob-role" className={label}>Your role</label>
                  <select id="ob-role" value={form.role} onChange={(e) => set('role', e.target.value)} className={input} {...field('role')}>
                    <option value="">Choose…</option>
                    {ROLES.map((r) => <option key={r}>{r}</option>)}
                    <option value="Other">Other</option>
                  </select>
                  {form.role === 'Other' && (
                    <input aria-label="Your role" value={form.roleOther} onChange={(e) => set('roleOther', e.target.value)} maxLength={100} placeholder="e.g. Head of Research" className={`${input} mt-2`} />
                  )}
                  {err('role')}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="ob-company" className={label}>Startup name</label>
                  <input id="ob-company" value={form.company} onChange={(e) => set('company', e.target.value)} autoComplete="organization" maxLength={100} placeholder="e.g. Krishi Mitra AI" className={input} {...field('company')} />
                  {err('company')}
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="ob-linkedin" className={label}>LinkedIn{optional}</label>
                <input id="ob-linkedin" value={form.linkedin} onChange={(e) => set('linkedin', e.target.value)} inputMode="url" autoComplete="url" maxLength={300} placeholder="linkedin.com/in/your-name" className={input} {...field('linkedin')} />
                {err('linkedin')}
              </div>
            </>
          )}

          <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center gap-3">
            <div className="sm:ml-auto flex flex-col-reverse sm:flex-row gap-3">
              <button type="submit" disabled={saving || uploading}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-[10px] bg-gray-900 hover:bg-gray-800 dark:bg-white dark:hover:bg-gray-100 text-white dark:text-gray-900 text-sm font-semibold disabled:opacity-60">
                {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
                {saving ? 'Saving…' : 'Continue'}
              </button>
            </div>
          </div>
        </form>

        <p className="mt-5 text-[13px] text-gray-600 dark:text-gray-400">
          Next: add your startup.
        </p>
        <p className="mt-2 text-[13px] text-gray-500 dark:text-gray-400 break-all">Signed in as {user.email}</p>
      </main>
    </div>
  );
}
