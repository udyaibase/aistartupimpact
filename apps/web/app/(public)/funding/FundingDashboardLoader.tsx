'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import FundingDashboardSkeleton from './_components/FundingDashboardSkeleton';

const FundingDashboard = dynamic(() => import('./FundingDashboard'), { ssr: false, loading: () => <FundingDashboardSkeleton /> });

type Rounds = React.ComponentProps<typeof FundingDashboard>['data'];

/**
 * The interactive funding dashboard, loaded after the page has shown: its charts and filters need every round,
 * which would otherwise travel inside the page itself. The rest of /funding (latest rounds, cities, investors,
 * FAQ) is in the page for readers and search engines.
 */
export default function FundingDashboardLoader() {
  const [rounds, setRounds] = useState<Rounds | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    fetch('/api/funding/rounds')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { rounds?: Rounds }) => setRounds(data.rounds || []))
      .catch(() => setFailed(true));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm text-gray-600 dark:text-gray-300 font-jakarta">Couldn&apos;t load the funding dashboard.</p>
        <button type="button" onClick={load} className="mt-3 min-h-[44px] rounded-lg px-4 text-sm font-semibold text-brand hover:bg-brand/5">
          Try again
        </button>
      </div>
    );
  }
  if (!rounds) return <FundingDashboardSkeleton />;
  return <FundingDashboard data={rounds} />;
}
