import { redirect } from 'next/navigation';
import { getEmployerSession } from '@/lib/employer-auth';
import PortalFeedback from '@/components/feedback/PortalFeedback';

export const metadata = { title: 'Feedback' };

/** Ideas and feedback about the hiring portal. Getting help is on the Help page, which this links to. */
export default async function EmployerFeedbackPage() {
  // The portal layout shows a page bare when nobody is signed in (the sign-in pages rely on that), so each page checks.
  const session = await getEmployerSession();
  if (!session) redirect('/employer/login');
  return <PortalFeedback apiPath="/api/employer/feedback" portalName="hiring portal" supportHref="/employer/help" />;
}
