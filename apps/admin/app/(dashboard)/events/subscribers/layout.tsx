/** Sending a campaign to event subscribers goes out 100 at a time in one request: give it five minutes, not the short default. */
export const maxDuration = 300;

export default function EventSubscribersLayout({ children }: { children: React.ReactNode }) {
  return children;
}
