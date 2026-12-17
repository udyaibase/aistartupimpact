import FoundersList, { foundersMetadata } from './FoundersList';

// The plain founders list: no search, no filter, page 1. Built at most every 5 minutes and served from the cache,
// because it does not read the request. An address with ?q, ?city, ?topic or ?page is answered by find/page.tsx
// (see the rewrites in next.config.mjs), without changing the address.
export const revalidate = 300;

export const metadata = foundersMetadata({});

export default function FoundersPage() {
  return <FoundersList sp={{}} />;
}
