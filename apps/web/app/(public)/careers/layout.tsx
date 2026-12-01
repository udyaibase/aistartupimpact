import type { Metadata } from 'next';

const SITE = 'https://udyaibase.com';
const DESCRIPTION = 'Work at Udyaibase, the platform following India’s AI startups. Remote internships and full-time roles across engineering, content, design and growth.';

export const metadata: Metadata = {
  title: 'Careers: Internships and Full-Time Roles',
  description: DESCRIPTION,
  alternates: { canonical: '/careers' },
  openGraph: {
    title: 'Careers at Udyaibase',
    description: DESCRIPTION,
    url: `${SITE}/careers`,
    siteName: 'Udyaibase',
    type: 'website',
    images: [{ url: `${SITE}/og/careers.png`, width: 1200, height: 630, alt: 'Careers at Udyaibase' }],
  },
  twitter: { card: 'summary_large_image', title: 'Careers at Udyaibase', description: DESCRIPTION, site: '@udyaibase' },
  robots: { index: true, follow: true },
};

/**
 * Only the page itself is described here. Each open role's JobPosting data comes from the careers widget, built from
 * the roles that are really open, so Google never sees a job that doesn't exist.
 */
export default function CareersLayout({ children }: { children: React.ReactNode }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'Careers at Udyaibase',
    description: DESCRIPTION,
    url: `${SITE}/careers`,
    isPartOf: { '@type': 'WebSite', name: 'Udyaibase', url: SITE },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      {children}
    </>
  );
}
