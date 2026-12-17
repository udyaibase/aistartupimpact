import type { Metadata } from 'next';
import AllTools, { allToolsMetadata, pageFrom } from '../../AllTools';

// Pages 2, 3, ... of the full tools list. People and search engines use /tools/all?page=N; next.config.mjs sends
// that here without changing the address, so each page is built once, kept for 5 minutes and served from the
// cache instead of being built again for every visitor.
export const revalidate = 300;
export const generateStaticParams = async () => [];

type Props = { params: Promise<{ n: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return allToolsMetadata(pageFrom((await params).n));
}

export default async function AllToolsPagedPage({ params }: Props) {
  return <AllTools page={pageFrom((await params).n)} />;
}
