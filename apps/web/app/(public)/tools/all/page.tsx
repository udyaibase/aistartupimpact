import AllTools, { allToolsMetadata } from './AllTools';

// Page 1 of the full tools list. Built at most every 5 minutes and served from the cache: it does not read the
// request. An address with ?page=N is answered by p/[n]/page.tsx (see the rewrite in next.config.mjs); searches
// and filters are applied in the browser, which asks /api/tools/search.
export const revalidate = 300;

export const metadata = allToolsMetadata(1);

export default function AllToolsPage() {
  return <AllTools page={1} />;
}
