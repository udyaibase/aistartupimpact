'use client';

import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';

const FundingDashboard = dynamic(() => import('./FundingDashboard'), { ssr: false, loading: () => <DashboardSkeleton /> });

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
  if (!rounds) return <DashboardSkeleton />;
  return <FundingDashboard data={rounds} />;
}

/** Holds the dashboard's first screen of space, so the page doesn't jump when it arrives. */
function DashboardSkeleton() {
  return (
    <div className="space-y-4 sm:space-y-8 min-h-[900px] sm:min-h-[1100px]" aria-busy="true" aria-label="Loading the funding dashboard">
      <div className="h-10 w-56 rounded-lg bg-gray-200/70 dark:bg-gray-800 animate-pulse" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 sm:h-32 rounded-xl bg-gray-200/70 dark:bg-gray-800 animate-pulse" />)}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="h-72 rounded-xl bg-gray-200/70 dark:bg-gray-800 animate-pulse" />
        <div className="h-72 rounded-xl bg-gray-200/70 dark:bg-gray-800 animate-pulse" />
      </div>
    </div>
  );
}
