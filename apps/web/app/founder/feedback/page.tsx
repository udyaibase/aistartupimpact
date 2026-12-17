import { requireFounderAuth } from '@/lib/founder-auth';
import PortalFeedback from '@/components/feedback/PortalFeedback';

export const metadata = { title: 'Feedback' };

export default async function FounderFeedbackPage() {
  await requireFounderAuth();
  return <PortalFeedback apiPath="/api/founder/feedback" portalName="founder portal" supportHref="/founder/support" />;
}
