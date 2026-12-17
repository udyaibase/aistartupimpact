import { notFound } from 'next/navigation';
import { founderNudgeHtml } from '@udyaibase/utils';
import { engagementContent, type EngagementEmail, type FounderFacts } from '@/lib/founder/engagement';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Founder emails (preview)', robots: { index: false, follow: false } };

/**
 * Every founder reminder email, rendered with made-up sample data, to read before any are switched on.
 * Only on a developer's machine: on the live site this address does not exist.
 */
export default function FounderEmailsPreview() {
  if (process.env.NODE_ENV === 'production') notFound();

  const sample: FounderFacts = {
    name: 'Asha',
    accountAgeDays: 120,
    listing: { name: 'Acme AI', slug: 'acme-ai', kind: 'startup', isLive: true, isVerified: true, missing: ['a logo', 'your city'], updatedDaysAgo: 120 },
    founderMissing: ['a photo', 'a short bio'],
    viewsLast7Days: 42,
    viewsLast30Days: 180,
    daysSinceLastPost: 45,
    openJobs: 0,
    upcomingEvents: 0,
    lastSignInDaysAgo: 40,
  };
  const kinds: { type: EngagementEmail; when: string }[] = [
    { type: 'list_startup', when: 'Account is 3 days old with no startup. Then every 30 days.' },
    { type: 'complete_profile', when: 'The live startup profile is missing something. Every 30 days.' },
    { type: 'verify_listing', when: 'The live startup is not verified. Every 30 days.' },
    { type: 'complete_founder_profile', when: 'The founder’s own page is missing a photo, bio or LinkedIn. Every 45 days.' },
    { type: 'come_back', when: 'Not signed in for 30 days, and the profile had at least 5 views in that time. Every 60 days.' },
    { type: 'views_report', when: 'At least 5 views this week. Every 14 days.' },
    { type: 'refresh_profile', when: 'Profile not edited for 90 days. Every 60 days.' },
    { type: 'post_update', when: 'Verified startup with no post for 30 days. Every 30 days.' },
    { type: 'post_job', when: 'Verified startup with no open job. Every 60 days.' },
    { type: 'post_event', when: 'Verified startup with no upcoming event. Every 90 days.' },
  ];

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '32px 16px', fontFamily: 'system-ui, sans-serif', color: '#111827', background: '#fff' }}>
      <h1 style={{ fontSize: 24, fontWeight: 700 }}>Founder reminder emails</h1>
      <p style={{ color: '#4b5563', marginTop: 8 }}>
        Sample data only (Asha at Acme AI). A founder gets at most one of these a week, none after four are ignored, and every one has a one-click unsubscribe.
        Sending is {process.env.FOUNDER_ENGAGEMENT_EMAILS === 'on' ? 'ON' : 'OFF'} on this machine.
      </p>
      {kinds.map(({ type, when }) => {
        const c = engagementContent(type, sample);
        const html = founderNudgeHtml({ name: sample.name, title: c.title, paragraphs: c.paragraphs, ctaLabel: c.ctaLabel, ctaUrl: `https://udyaibase.com${c.ctaPath}`, unsubscribeUrl: 'https://udyaibase.com/email-preferences' });
        return (
          <section key={type} style={{ marginTop: 32 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700 }}>{type}</h2>
            <p style={{ fontSize: 13, color: '#4b5563', margin: '4px 0' }}>When: {when}</p>
            <p style={{ fontSize: 14, margin: '4px 0 8px' }}><strong>Subject:</strong> {c.subject}</p>
            <iframe title={`${type} email`} srcDoc={html} sandbox="" style={{ width: '100%', height: 520, border: '1px solid #e5e7eb', borderRadius: 8, background: '#fff' }} />
          </section>
        );
      })}
    </main>
  );
}
