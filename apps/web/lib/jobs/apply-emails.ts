import { sendEmail } from '@/lib/email/send';

const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://udyaibase.com').replace(/\/$/, '');

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function shell(body: string): string {
  return `<!doctype html><html><body style="margin:0;background:#F7F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2937">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px">
<tr><td style="padding:32px">${body}</td></tr></table>
<p style="font-size:12px;color:#6b7280;margin:16px 0 0">Udyaibase &middot; AI jobs at India's startups</p>
</td></tr></table></body></html>`;
}

export const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#A50F15;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px">${label}</a>`;

/** One row of the details table: a label on the left, the value on the right. */
const detailRow = (label: string, value: string) =>
  `<tr><td style="padding:6px 0;font-size:14px;color:#6b7280;width:120px;vertical-align:top">${label}</td><td style="padding:6px 0;font-size:14px;color:#111827;font-weight:600">${value}</td></tr>`;

const detailsTable = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;padding:8px 0">${rows.map(([l, v]) => detailRow(l, v)).join('')}</table>`;

const today = () => new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

/**
 * "Application received". Signed in: the button opens the application in My applications. Guests: the button opens
 * the private status page (the only copy of its token), and a second step offers to keep it in an account, where
 * every application sent with this email appears once they sign in with it.
 * Returns the send, so the caller can wait for it after the response (see the apply route).
 */
export function sendApplicationReceived(opts: {
  to: string; name: string; jobTitle: string; company: string; statusToken: string; applicationId?: string; inAccount?: boolean;
}) {
  const first = esc(opts.name.split(' ')[0] || opts.name);
  const company = esc(opts.company);
  const track = opts.inAccount && opts.applicationId ? `${SITE}/my-applications/${opts.applicationId}` : `${SITE}/applications/${opts.statusToken}`;
  const account = opts.inAccount
    ? `<p style="margin:0 0 8px;font-size:15px;line-height:1.6">This application is saved in your Udyaibase account. You can see it, with every other application, in My applications.</p>`
    : `<h2 style="font-size:16px;margin:28px 0 8px">Keep all your applications in one place</h2>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Sign in to Udyaibase with this email address. We send a six digit code, no password needed. This application, and any others you send with this email, will then appear in My applications.</p>
<p style="margin:0 0 8px"><a href="${SITE}/my-applications" style="color:#A50F15;font-weight:600;font-size:15px;text-decoration:underline">Open My applications</a></p>`;
  return sendEmail({
    to: opts.to,
    subject: `Application received: ${opts.jobTitle} at ${opts.company}`,
    type: 'job_application_received',
    html: shell(`
<h1 style="font-size:20px;margin:0 0 16px">Your application has been sent</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">Hi ${first},</p>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">Thank you for applying. ${company} has received your application.</p>
${detailsTable([['Role', esc(opts.jobTitle)], ['Company', company], ['Applied on', today()]])}
<h2 style="font-size:16px;margin:0 0 8px">What happens next</h2>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">The hiring team will review your application. We will email you when your status changes. You can check its status, withdraw it, or delete your data at any time.</p>
<p style="margin:0 0 8px">${button(track, 'Track your application')}</p>
${account}
<p style="margin:28px 0 0;font-size:13px;color:#6b7280;line-height:1.6">${opts.inAccount ? 'Only you can see this application when signed in.' : 'Keep this email private. Anyone with the tracking link can see your application status.'}</p>
<p style="margin:12px 0 0;font-size:13px;color:#6b7280;line-height:1.6">Did not apply? Someone may have used your email address. Open the tracking link and choose Delete my data. We will send a code to this address to confirm it is you.</p>`),
  });
}

/** Tells the hiring team a new candidate applied. No candidate PII beyond the name. Returns the send. */
export function sendNewApplicationAlert(opts: { to: string; candidateName: string; jobTitle: string; jobId: string; matched: number; total: number; source: string }) {
  const link = `${SITE}/employer/applications?job=${opts.jobId}`;
  const rows: [string, string][] = [['Candidate', esc(opts.candidateName)], ['Role', esc(opts.jobTitle)], ['Applied via', esc(opts.source)]];
  if (opts.total > 0) rows.push(['Skills match', `${opts.matched} of ${opts.total}`]);
  return sendEmail({
    to: opts.to,
    subject: `New applicant for ${opts.jobTitle}: ${opts.candidateName}`,
    type: 'job_application_alert',
    html: shell(`
<h1 style="font-size:20px;margin:0 0 16px">New applicant for ${esc(opts.jobTitle)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6">A new candidate has applied. Here are the details.</p>
${detailsTable(rows)}
<p style="margin:0 0 24px">${button(link, 'Review candidate')}</p>
<p style="margin:0;font-size:13px;color:#6b7280;line-height:1.6">Candidates who hear back within two days are far more likely to accept an offer.</p>`),
  });
}
