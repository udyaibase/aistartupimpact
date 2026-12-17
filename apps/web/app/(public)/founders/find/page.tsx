import type { Metadata } from 'next';
import FoundersList, { foundersMetadata } from '../FoundersList';

// The founders list for a search, a filter or a later page. People use /founders?q=...; next.config.mjs sends
// that here without changing the address. The results themselves are kept for 5 minutes (lib/founder/public-profile.ts).
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return foundersMetadata(await searchParams);
}

export default async function FoundersFindPage({ searchParams }: Props) {
  return <FoundersList sp={await searchParams} />;
}
