import type { Metadata } from 'next';
import LeadPage from '@/components/leads/LeadPage';

const title = 'Partner with Udyaibase — Sponsorship, Events & Media Partnerships';
const description = 'Reach India’s AI founders, builders and investors. Tell us what you have in mind and the Udyaibase team will reply by email.';

export const metadata: Metadata = {
  title: { absolute: `${title} | Udyaibase` },
  description,
  alternates: { canonical: '/partner' },
  openGraph: { title, description, url: 'https://udyaibase.com/partner', type: 'website', images: [{ url: '/og-image.webp', width: 2250, height: 1181 }] },
  twitter: { card: 'summary_large_image', title, description, images: ['/og-image.webp'] },
};

export default function PartnerPage() {
  return (
    <LeadPage
      kind="PARTNER"
      kicker="Partner with us"
      title="Reach the people building"
      accent="AI in India."
      intro="Sponsorships, media partnerships and events. Tell us what you have in mind, and someone from the team will reply by email."
      steps={[
        { title: 'Send the form', desc: 'A few questions about you and what you want to do.' },
        { title: 'We read it', desc: 'A person on the team reads every request.' },
        { title: 'We reply by email', desc: 'With ideas, options or questions, to the address you give.' },
      ]}
      points={['Sponsorship', 'Media partnership', 'Events']}
    />
  );
}
