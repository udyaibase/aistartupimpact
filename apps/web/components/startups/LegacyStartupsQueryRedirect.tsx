'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const FILTER_KEYS = ['q', 'stage', 'category', 'sub', 'role', 'businessType', 'status', 'city', 'country', 'employeeRange', 'funding', 'sort'];

/**
 * The list of startups used to live on /startups, with its filters in the address (/startups?city=Pune). It is now at
 * /startups/all, so an old link or bookmark that carries filters is sent there with the same filters.
 */
export default function LegacyStartupsQueryRedirect() {
  const router = useRouter();
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    if (FILTER_KEYS.some((k) => sp.get(k))) router.replace(`/startups/all${window.location.search}`);
  }, [router]);
  return null;
}
