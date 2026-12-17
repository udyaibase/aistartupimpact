import PortalFeedback from '@/components/feedback/PortalFeedback';

export const metadata = { title: 'Feedback' };

export default function OrganizerFeedbackPage() {
  return <PortalFeedback apiPath="/api/organizer/feedback" portalName="events portal" supportHref="/organizer/support" />;
}
