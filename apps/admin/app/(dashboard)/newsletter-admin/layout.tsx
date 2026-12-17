/** Sending a campaign works in runs of up to four minutes (see lib/newsletter-send.ts), so this section gets five. */
export const maxDuration = 300;

export default function NewsletterAdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
