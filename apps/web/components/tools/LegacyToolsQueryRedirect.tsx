'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const FILTER_KEYS = ['q', 'category', 'sub', 'pricing', 'tags', 'tag', 'trial', 'sort', 'view', 'page'];

/**
 * The list of tools used to live on /tools, with its filters in the address (/tools?pricing=FREE). It is now at
 * /tools/all, so an old link or bookmark that carries filters is sent there with the same filters.
 */
export default function LegacyToolsQueryRedirect() {
  const router = useRouter();
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (FILTER_KEYS.some((k) => sp.get(k))) router.replace(`/tools/all${window.location.search}`);
  }, [router]);
  return null;
}
