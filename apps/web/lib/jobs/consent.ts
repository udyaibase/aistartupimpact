/** The exact consent shown above the resume upload; stored with each application (DPDP notice). */
export function applyConsentText(companyName: string): string {
  return `Your resume and details are shared with ${companyName} for this role. Udyaibase runs the application and may create an AI summary, with your contact details removed, to help the hiring team review it. A person makes every decision. Our AI service provider is listed in our Privacy Policy. `
    + 'If you upload a resume but don’t submit, it is deleted within 24 hours. Applications are deleted 6 months after a decision or 12 months after the job closes. '
    + 'If you choose to join the company’s talent pool, it lasts 12 months; we remind you before it ends, and if you don’t renew, your details are deleted within 30 days unless an application is still in progress. '
    + 'You can withdraw or delete your application at any time from the link we email you. By applying you confirm you are 18 or older.';
}

/** Shown next to the optional autofill tick. Nothing reaches the AI provider unless this is ticked. */
export const AUTOFILL_CONSENT_TEXT = 'Fill in the form for me. This sends my resume, including my contact details, to an AI service provider listed in our Privacy Policy to read it. I’ll check the details before sending.';
