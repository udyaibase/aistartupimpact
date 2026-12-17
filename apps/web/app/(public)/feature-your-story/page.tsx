import type { Metadata } from 'next';
import LeadPage from '@/components/leads/LeadPage';

const title = 'Feature Your Startup Story on Udyaibase';
const description = 'Building an AI startup in India? Tell us your story. If it fits, the Udyaibase team features it on the website, on LinkedIn, or both.';

export const metadata: Metadata = {
  title: { absolute: `${title} | Udyaibase` },
  description,
  alternates: { canonical: '/feature-your-story' },
  openGraph: { title, description, url: 'https://udyaibase.com/feature-your-story', type: 'website', images: [{ url: '/og-image.webp', width: 2250, height: 1181 }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.webp'] },
};

export default function FeatureYourStoryPage() {
  return (
    <LeadPage
      kind="STORY"
      kicker="Feature your story"
      title="Building something in AI?"
      accent="Tell us the story."
      intro="We feature founders building AI in India, on the website and on LinkedIn. Tell us what you are building and what has happened so far."
      steps={[
        { title: 'Send your story', desc: 'In your own words. Plain and true beats polished.' },
        { title: 'Our editors read it', desc: 'We look for something real: users, a hard problem, a lesson.' },
        { title: 'We reply by email', desc: 'If it fits, we write back to plan it with you.' },
      ]}
      points={['Free', 'No pay-to-play', 'Read by an editor']}
    />
  );
}
