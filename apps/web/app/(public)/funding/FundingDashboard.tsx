"use client";

import { createPortal } from 'react-dom';
import { stageTone } from '@/lib/funding/stage-tone';
import { CompanyMark } from '@/components/ui/DefaultMarks';
import React, { useState, useMemo, useEffect } from 'react';
import { MapPin, Building2, Map as MapIcon } from 'lucide-react';
import { useUser } from '@/components/UserProvider';
import { SignupCard } from '@/components/auth/BrowseSignupPrompt';
import { FUNDING_SIGNUP_LINES } from './FundingSignupNudge';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

import { standardizeCityName } from '@udyaibase/utils/src/cities';
import FundingDownloads from './FundingDownloads';
import { roundDate, roundLabel } from '@/lib/funding/format';
import { inrPaiseOf } from '@/lib/funding/insights';

interface FundingRound {
  id: string;
  roundType: string;
  amountInr: number | null;
  amountUsd: number | null;
  announcedAt: string;
  leadInvestors: string[];
  allInvestors: string[];
  startupName: string;
  startupSlug: string;
  headquartersCity: string | null;
  startupCategory: string | null;
  startupLogoUrl: string | null;
  /** /funding/<slug> page for this round (null until the slug migration has run). */
  slug?: string | null;
  /** Headquartered in India (server-side, standard city list). */
  inIndia?: boolean;
}

type Scope = 'india' | 'global';

const FREE_ROWS_LIMIT = 5;

// Chart tooltips use a fixed dark surface so the label stays readable in light and dark mode
const TOOLTIP_STYLE = {
  contentStyle: { backgroundColor: '#111827', border: '1px solid #374151', borderRadius: '8px', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.2)' },
  labelStyle: { color: '#f9fafb', fontWeight: 600, marginBottom: 2 },
  itemStyle: { color: '#e5e7eb' },
};

export default function FundingDashboard({ data: allRounds }: { data: FundingRound[] }) {
  const { user } = useUser();
  // India-first: Indian startups by default, everything with the Global switch. Kept in the URL (?scope=global)
  // so a view can be shared; read after load so the cached page stays the same for everyone.
  const [scope, setScope] = useState<Scope>('india');
  // The hero in the page leaves an empty holder for the India / Global switch; it exists once the page is in the browser.
  const [tabsHolder, setTabsHolder] = useState<HTMLElement | null>(null);
  useEffect(() => { setTabsHolder(document.getElementById('funding-scope-tabs')); }, []);
  // The short note beside "Last updated" in the hero says which startups the numbers cover.
  useEffect(() => {
    const note = document.getElementById('funding-scope-note');
    if (note) note.textContent = scope === 'india' ? 'Startups headquartered in India' : 'All AI startups we track, including Indian-founded startups based abroad';
  }, [scope]);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('scope') === 'global') setScope('global');
  }, []);
  const changeScope = (next: Scope) => {
    setScope(next);
    setFilterCity('All');
    setFilterInvestor('All');
    const url = new URL(window.location.href);
    if (next === 'global') url.searchParams.set('scope', 'global'); else url.searchParams.delete('scope');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  };
  const indiaCount = useMemo(() => allRounds.filter((d) => d.inIndia).length, [allRounds]);
  const rawData = useMemo(() => (scope === 'india' ? allRounds.filter((d) => d.inIndia) : allRounds), [allRounds, scope]);
  const where = scope === 'india' ? 'in India' : 'worldwide';
  const data = useMemo(() => {
    return rawData.map(d => ({
      ...d,
      headquartersCity: d.headquartersCity ? standardizeCityName(d.headquartersCity) : null
    }));
  }, [rawData]);

  const [filterStage, setFilterStage] = useState('All');
  const [filterYear, setFilterYear] = useState('All');
  const [filterInvestor, setFilterInvestor] = useState('All');
  const [filterSector, setFilterSector] = useState('All');
  const [filterCity, setFilterCity] = useState('All');
  const [filterAmountMin, setFilterAmountMin] = useState(0);
  const [filterAmountMax, setFilterAmountMax] = useState(Infinity);
  const [visibleRows, setVisibleRows] = useState(20);
  // The popup card that asks a signed-out reader to sign up, opened from "See all rounds" under the table.
  const [askSignup, setAskSignup] = useState(false);
  const ROWS_PER_PAGE = 20;

  // Format amount — prefer USD (more accurate for 2026 rounds), fallback to INR
  const formatAmount = (row: FundingRound) => {
    if (row.amountUsd && Number(row.amountUsd) > 0) {
      const usd = Number(row.amountUsd) / 100;
      if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
      if (usd >= 1e6) return `$${(usd / 1e6).toFixed(0)}M`;
      return `$${(usd / 1e3).toFixed(0)}K`;
    }
    if (row.amountInr && Number(row.amountInr) > 0) {
      return `₹${(Number(row.amountInr) / 10000000).toFixed(1)}Cr`;
    }
    return 'Undisclosed';
  };

  // For sorting/highlighting: the round's rupee amount (stored for every round, converted at its announcement-date rate).
  const getAmountForSort = (row: FundingRound) => inrPaiseOf(row);

  // Determine if row should be featured (top 3-4 deals only)
  const topDeals = useMemo(() => {
    const sorted = [...data].sort((a, b) => getAmountForSort(b) - getAmountForSort(a));
    return new Set(sorted.slice(0, 3).map(d => d.id));
  }, [data]);

  // Format chart Y-axis values in USD millions
  const formatChartValue = (value: number) => {
    if (value >= 1000) return `$${(value / 1000).toFixed(1)}B`;
    return `$${value}M`;
  };

  // Calculate YTD period dynamically based on actual data
  const ytdStats = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth();
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const ytdDeals = data.filter(d => new Date(d.announcedAt).getFullYear() === currentYear);
    const ytdTotal = ytdDeals.reduce((acc, curr) => acc + (Number(curr.amountUsd || 0) / 100), 0);
    const display = ytdTotal >= 1e9 ? `$${(ytdTotal / 1e9).toFixed(1)}B` : ytdTotal >= 1e6 ? `$${(ytdTotal / 1e6).toFixed(0)}M` : `$${(ytdTotal / 1e3).toFixed(0)}K`;
    const label = `Jan–${monthNames[currentMonth]} ${currentYear}`;
    return { display, label, deals: ytdDeals.length };
  }, [data]);

  // Calculate largest single round
  const largestRound = useMemo(() => {
    if (data.length === 0) return null;
    const sorted = [...data].sort((a, b) => getAmountForSort(b) - getAmountForSort(a));
    const largest = sorted[0];
    const amount = Number(largest.amountUsd || 0) / 100;
    const displayAmount = amount >= 1e9 ? `$${(amount / 1e9).toFixed(1)}B` : `$${(amount / 1e6).toFixed(0)}M`;
    const date = new Date(largest.announcedAt);
    const monthYear = date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    return {
      startup: largest.startupName,
      amount: displayAmount,
      date: monthYear
    };
  }, [data]);

  // Compute Total Capital Raised
  const totalRaisedUsd = useMemo(() => {
    return data.reduce((acc, curr) => acc + (Number(curr.amountUsd || 0) / 100), 0);
  }, [data]);

  const totalDisplay = totalRaisedUsd >= 1e9
    ? `$${(totalRaisedUsd / 1e9).toFixed(1)}B`
    : `$${(totalRaisedUsd / 1e6).toFixed(0)}M`;

  // Use real category from database, fallback to 'Other AI'
  const getSector = (startupName: string, row?: FundingRound) => {
    // If called with row (from table rendering), use real category
    if (row?.startupCategory) return row.startupCategory;
    // Fallback: lookup from data by name
    const match = data.find(d => d.startupName === startupName);
    return match?.startupCategory || 'Other';
  };

  // Helper to determine trend signal based on amount, recency, and deal characteristics
  const getTrendSignal = (row: FundingRound) => {
    const amount = Number(row.amountUsd || 0) / 100;
    const daysAgo = Math.floor((Date.now() - new Date(row.announcedAt).getTime()) / (1000 * 60 * 60 * 24));
    
    // Hot: Large deals (>$100M) announced in last 60 days
    if (amount >= 100e6 && daysAgo <= 60) {
      return { label: 'Hot', color: 'text-red-600 dark:text-red-400' };
    }
    
    // Rising: Medium-large deals ($10M-$100M) in last 90 days
    if (amount >= 10e6 && amount < 100e6 && daysAgo <= 90) {
      return { label: 'Rising', color: 'text-green-600 dark:text-green-400' };
    }
    
    // New: Any deal in last 30 days
    if (daysAgo <= 30) {
      return { label: 'New', color: 'text-blue-600 dark:text-blue-400' };
    }
    
    // Watch: Everything else
    return { label: 'Watch', color: 'text-gray-500 dark:text-gray-400' };
  };

  const filteredData = useMemo(() => {
    setVisibleRows(ROWS_PER_PAGE);
    const matched = data.filter(d => {
      const matchStage = filterStage === 'All' || d.roundType.toLowerCase().includes(filterStage.toLowerCase());
      const matchYear = filterYear === 'All' || new Date(d.announcedAt).getFullYear().toString() === filterYear;
      const matchInvestor = filterInvestor === 'All' || (d.leadInvestors && d.leadInvestors.some(inv => inv === filterInvestor));
      const matchSector = filterSector === 'All' || (d.startupCategory || 'Other') === filterSector;
      const matchCity = filterCity === 'All' || d.headquartersCity === filterCity;

      const amount = Number(d.amountUsd || 0) / 100;
      const matchAmount = amount >= filterAmountMin && amount <= filterAmountMax;

      return matchStage && matchYear && matchInvestor && matchSector && matchCity && matchAmount;
    });

    return matched.sort((a, b) => {
      const aF = getAmountForSort(a) > 1000000000;
      const bF = getAmountForSort(b) > 1000000000;
      if (aF && !bF) return -1;
      if (!aF && bF) return 1;
      return new Date(b.announcedAt).getTime() - new Date(a.announcedAt).getTime();
    });
  }, [data, filterStage, filterYear, filterInvestor, filterSector, filterCity, filterAmountMin, filterAmountMax]);

  // Chart Data: Deal Size Distribution
  // Rounds and money per stage, early to late. Round types arrive as "PRE_SERIES_A" or "Series A", so
  // underscores and dashes are read as spaces before matching (without that, every Series round fell into "Other").
  const stageData = useMemo(() => {
    const order = ['Seed', 'Series A', 'Series B', 'Late Stage', 'Other'];
    const map = new Map<string, { value: number; amount: number }>();
    data.forEach(d => {
      let stage = 'Other';
      const lr = d.roundType.toLowerCase().replace(/[_-]+/g, ' ');
      if (lr.includes('seed') || lr.includes('angel')) stage = 'Seed';
      else if (lr.includes('series a')) stage = 'Series A';
      else if (lr.includes('series b')) stage = 'Series B';
      else if (lr.includes('series') || lr.includes('growth') || lr.includes('late')) stage = 'Late Stage';
      const cur = map.get(stage) || { value: 0, amount: 0 };
      map.set(stage, { value: cur.value + 1, amount: cur.amount + Number(d.amountUsd || 0) / 100 });
    });
    return order.filter((name) => map.has(name)).map((name) => ({ name, ...map.get(name)! }));
  }, [data]);
  const stageTotal = stageData.reduce((n, e) => n + e.value, 0);
  const topStage = stageData.reduce<{ name: string; value: number; amount: number } | null>((best, e) => (!best || e.value > best.value ? e : best), null);
  const shortUsd = (n: number) => (n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n > 0 ? `$${Math.round(n / 1e3)}K` : '—');
  // The bars in "Top sectors" and "Top cities": black for the leader, then lighter greys by rank (white first in
  // dark mode). No colour, so the two lists read as one quiet pair.
  const RANK_BAR = ['bg-gray-900 dark:bg-white', 'bg-gray-700 dark:bg-gray-300', 'bg-gray-500 dark:bg-gray-400', 'bg-gray-400 dark:bg-gray-500', 'bg-gray-300 dark:bg-gray-600'];
  const PIE_COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ef4444', '#6b7280'];

  // Sector Breakdown Analysis (using real category from database)
  const sectorData = useMemo(() => {
    const sectorMap = new Map<string, { count: number; amount: number }>();
    
    data.forEach(d => {
      const sector = d.startupCategory || 'Other';
      
      const current = sectorMap.get(sector) || { count: 0, amount: 0 };
      sectorMap.set(sector, {
        count: current.count + 1,
        amount: current.amount + (Number(d.amountUsd || 0) / 100)
      });
    });
    
    return Array.from(sectorMap.entries())
      .map(([name, data]) => ({ name, count: data.count, amount: data.amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [data]);

  // Top Investors Analysis - Enhanced for the new section
  const topInvestors = useMemo(() => {
    const investorMap = new Map<string, { deals: number; totalAmount: number; companies: string[] }>();
    
    data.forEach(d => {
      d.leadInvestors?.forEach(inv => {
        const current = investorMap.get(inv) || { deals: 0, totalAmount: 0, companies: [] };
        investorMap.set(inv, {
          deals: current.deals + 1,
          totalAmount: current.totalAmount + (Number(d.amountUsd || 0) / 100),
          companies: [...current.companies, d.startupName].slice(0, 3) // Keep top 3 companies
        });
      });
    });
    
    return Array.from(investorMap.entries())
      .map(([name, data]) => ({ 
        name, 
        deals: data.deals, 
        totalAmount: data.totalAmount,
        companies: data.companies
      }))
      .sort((a, b) => b.deals - a.deals)
      .slice(0, 8);
  }, [data]);

  // City Distribution Analysis
  const cityData = useMemo(() => {
    const cityMap = new Map<string, { count: number; amount: number }>();
    
    data.forEach(d => {
      if (d.headquartersCity) {
        const current = cityMap.get(d.headquartersCity) || { count: 0, amount: 0 };
        cityMap.set(d.headquartersCity, {
          count: current.count + 1,
          amount: current.amount + (Number(d.amountUsd || 0) / 100)
        });
      }
    });
    
    return Array.from(cityMap.entries())
      .map(([name, data]) => ({ name, count: data.count, amount: data.amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);
  }, [data]);

  // Chart Data: Momentum (Sum by Month/Year in USD Millions)
  const chartData = useMemo(() => {
    const map = new Map<string, number>();
    const validData = data.filter(row => row.announcedAt && !isNaN(new Date(row.announcedAt).getTime()));
    const sorted = [...validData].sort((a, b) => new Date(a.announcedAt).getTime() - new Date(b.announcedAt).getTime());

    sorted.forEach((row) => {
      const d = new Date(row.announcedAt);
      const monthYear = d.toLocaleString('default', { month: 'short', year: '2-digit' });
      const currentSum = map.get(monthYear) || 0;
      map.set(monthYear, currentSum + Number(row.amountUsd || 0) / 100_000_000);
    });

    return Array.from(map.entries()).map(([month, amount]) => ({
      name: month,
      amount: Math.round(amount)
    })).slice(-12);
  }, [data]);

  return (
    <div className="space-y-4 sm:space-y-8">
      {/* India / Global switch. It is drawn into the holder in the page's hero (beside the title), and the short
          note next to "Last updated" follows the choice. */}
      {tabsHolder && createPortal(
        <div role="tablist" aria-label="Funding data scope" className="inline-flex rounded-xl bg-gray-200/70 p-1 dark:bg-gray-800">
          {([['india', 'India', indiaCount], ['global', 'Global', allRounds.length]] as const).map(([key, label, count]) => (
            <button
              key={key}
              role="tab"
              aria-selected={scope === key}
              onClick={() => changeScope(key)}
              className={`h-10 rounded-[9px] px-[18px] text-sm font-jakarta transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${scope === key
                ? 'bg-white font-bold text-navy shadow-[0_1px_3px_rgba(11,15,25,0.12)] dark:bg-gray-950 dark:text-white'
                : 'font-semibold text-gray-600 hover:text-navy dark:text-gray-300 dark:hover:text-white'}`}
            >
              {label} <span className="font-semibold text-gray-500 dark:text-gray-400">{count}</span>
            </button>
          ))}
        </div>,
        tabsHolder,
      )}

      {/* Key figures: one card, four cells, the largest round in the dark cell */}
      <section aria-label="Key figures" className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 lg:grid-cols-4">
        {[
          { label: 'Total capital raised', value: `${totalDisplay}+`, note: `Across ${data.length} tracked ${data.length === 1 ? 'deal' : 'deals'}` },
          { label: `Raised in ${new Date().getFullYear()}`, value: `${ytdStats.display}+`, note: `${ytdStats.deals} ${ytdStats.deals === 1 ? 'deal' : 'deals'}, ${ytdStats.label}` },
          { label: 'AI-only deals tracked', value: String(data.length), note: 'Funding rounds on record' },
        ].map((x, i) => (
          <div key={x.label} className={`flex min-w-0 flex-col gap-1.5 border-gray-100 p-4 dark:border-gray-800 sm:gap-2 sm:p-6 ${i % 2 === 0 ? 'border-r' : 'lg:border-r'} ${i < 2 ? 'border-b lg:border-b-0' : ''}`}>
            <span className="text-xs font-semibold text-gray-500 dark:text-gray-400 font-jakarta sm:text-[13px]">{x.label}</span>
            <span className="font-sora text-2xl font-extrabold leading-none tracking-[-0.03em] text-navy dark:text-white sm:text-4xl">{x.value}</span>
            <span className="truncate text-xs text-gray-500 dark:text-gray-400 font-jakarta sm:text-[13px]">{x.note}</span>
          </div>
        ))}
        <div className="flex min-w-0 flex-col gap-1.5 bg-[#0B0F19] p-4 text-white dark:bg-gray-800 sm:gap-2 sm:p-6">
          <span className="text-xs font-semibold text-gray-300 font-jakarta sm:text-[13px]">Largest round</span>
          <span className="font-sora text-2xl font-extrabold leading-none tracking-[-0.03em] sm:text-4xl">{largestRound ? largestRound.amount : '—'}</span>
          <span className="truncate text-xs text-gray-300 font-jakarta sm:text-[13px]">{largestRound ? `${largestRound.startup} · ${largestRound.date}` : 'No rounds yet'}</span>
        </div>
      </section>

      {/* Sectors and cities side by side, the top five of each: the full breakdown is in the rounds table filters. */}
      <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
      {/* Sector Breakdown */}
      <div className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-6">
          <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-gray-900 dark:text-white" aria-hidden />
          <h2 className="section-title !font-extrabold tracking-[-0.01em] sm:!text-[19px]">Top sectors {where}</h2>
        </div>
        <div className="space-y-2.5 sm:space-y-3">
          {sectorData.slice(0, 5).map((sector, idx) => {
            const maxAmount = sectorData[0]?.amount || 1;
            const percentage = (sector.amount / maxAmount) * 100;
            return (
              <div key={sector.name}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-white">{sector.name}</span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{sector.count} deals • <span className="font-semibold text-gray-900 dark:text-white tabular-nums">${(sector.amount / 1e6).toFixed(1)}M</span></span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 sm:h-2.5">
                  <div
                    className={`${RANK_BAR[idx] ?? RANK_BAR[4]} h-2 sm:h-2.5 rounded-full transition-all duration-500`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>



      {/* City Distribution */}
      <div className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-6">
          <MapIcon className="w-4 h-4 sm:w-5 sm:h-5 text-gray-900 dark:text-white" aria-hidden />
          <h2 className="section-title !font-extrabold tracking-[-0.01em] sm:!text-[19px]">Top cities {scope === 'india' ? 'in India' : ''}</h2>
        </div>
        <div className="space-y-2.5 sm:space-y-3">
          {cityData.slice(0, 5).map((city, idx) => {
            const maxAmount = cityData[0]?.amount || 1;
            const percentage = (city.amount / maxAmount) * 100;
            return (
              <div key={city.name}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-gray-400 dark:text-gray-500" aria-hidden />
                    <span className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-white">{city.name}</span>
                  </div>
                  <span className="text-xs text-gray-500 dark:text-gray-400">{city.count} startups • <span className="font-semibold text-gray-900 dark:text-white tabular-nums">${(city.amount / 1e6).toFixed(1)}M</span></span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 sm:h-2.5">
                  <div
                    className={`${RANK_BAR[idx] ?? RANK_BAR[4]} h-2 sm:h-2.5 rounded-full transition-all duration-500`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      </div>

      {/* Embedded Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-8">
        <div className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6 lg:col-span-2">
          <h2 className="section-title !font-extrabold tracking-[-0.01em] sm:!text-[19px] mb-3 sm:mb-6">AI funding trends {where} (last 12 months)</h2>
          <div className="h-48 sm:h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 5, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#374151" opacity={0.2} />
                <XAxis dataKey="name" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: '#6b7280' }} dy={10} />
                <YAxis tickLine={false} axisLine={false} tickFormatter={formatChartValue} width={50} tick={{ fontSize: 12, fill: '#6b7280' }} />
                <Tooltip
                  cursor={{ fill: 'rgba(79, 70, 229, 0.05)' }}
                  {...TOOLTIP_STYLE}
                  formatter={(value: any) => [`$${Number(value).toLocaleString()}M`, 'Amount']}
                />
                <Bar dataKey="amount" fill="#4f46e5" radius={[4, 4, 0, 0]} maxBarSize={50} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 p-4 sm:p-6 flex flex-col">
          <h2 className="section-title !font-extrabold tracking-[-0.01em] sm:!text-[19px]">AI funding rounds by stage</h2>
          {topStage && (
            <p className="mt-1 text-xs sm:text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">
              Most rounds are <span className="font-semibold text-navy dark:text-white">{topStage.name}</span>: {topStage.value} of {stageTotal}
            </p>
          )}
          {/* The ring, with the total number of rounds in its centre */}
          <div className="relative mt-2 h-44 w-full sm:h-48 lg:h-auto lg:min-h-[11rem] lg:flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                <Pie
                  data={stageData}
                  cx="50%"
                  cy="50%"
                  innerRadius={54}
                  outerRadius={74}
                  paddingAngle={stageData.length > 1 ? 3 : 0}
                  stroke="none"
                  dataKey="value"
                >
                  {stageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  {...TOOLTIP_STYLE}
                  formatter={(value: any, name: any, props: any) => {
                    const percent = stageTotal ? ((value / stageTotal) * 100).toFixed(1) : '0';
                    return [`${value} deals (${percent}%)`, props.payload.name];
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-sora text-2xl font-extrabold leading-none tracking-[-0.02em] text-navy dark:text-white">{stageTotal}</span>
              <span className="mt-1 text-xs text-gray-500 dark:text-gray-400 font-jakarta">{stageTotal === 1 ? 'round' : 'rounds'}</span>
            </div>
          </div>
          {/* One row per stage: colour, name, rounds, share and money raised */}
          <ul className="mt-2 divide-y divide-gray-100 dark:divide-gray-800 font-jakarta">
            {stageData.map((entry, index) => {
              const percent = stageTotal ? Math.round((entry.value / stageTotal) * 100) : 0;
              return (
                <li key={entry.name} className="flex items-center gap-2.5 py-2 text-[13px]">
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                  <span className="min-w-0 flex-1 truncate font-semibold text-navy dark:text-white">{entry.name}</span>
                  <span className="shrink-0 tabular-nums text-gray-500 dark:text-gray-400">{entry.value} {entry.value === 1 ? 'round' : 'rounds'}</span>
                  <span className="w-9 shrink-0 text-right tabular-nums text-gray-500 dark:text-gray-400">{percent}%</span>
                  <span className="w-14 shrink-0 text-right font-bold tabular-nums text-navy dark:text-white">{shortUsd(entry.amount)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {/* Filterable Table */}
      <div id="funding-rounds-table" className="scroll-mt-28 rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900 overflow-hidden">



        {/* Filters Top Bar */}
        <div className="p-3 sm:p-5 border-b border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/30">
          
          {/* Active Investor Filter Badge */}
          {filterInvestor !== 'All' && (
            <div className="mb-3">
              <button
                onClick={() => setFilterInvestor('All')}
                className="text-sm bg-brand/10 text-brand px-4 py-1.5 rounded-full hover:bg-brand/20 flex items-center gap-2 transition-colors shadow-sm font-medium"
              >
                Filtering: <span className="font-semibold">{filterInvestor}</span> ✕
              </button>
            </div>
          )}

          {/* Title & Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <h2 className="font-sora font-bold text-sm sm:text-lg whitespace-nowrap flex-shrink-0 sm:mr-1">All AI funding rounds {scope === 'india' ? 'in India' : ''}</h2>

            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              <select className="input-field !min-h-0 py-1 sm:py-2 px-1.5 sm:px-3 shadow-sm text-xs sm:text-sm min-w-0 w-auto cursor-pointer rounded-lg sm:rounded-xl" value={filterStage} onChange={(e) => setFilterStage(e.target.value)}>
                <option value="All">All Stages</option>
                <option value="Seed">Pre-Seed & Seed</option>
                <option value="Series A">Series A</option>
                <option value="Series B">Series B</option>
              </select>

              <select className="input-field !min-h-0 py-1 sm:py-2 px-1.5 sm:px-3 shadow-sm text-xs sm:text-sm min-w-0 w-auto cursor-pointer rounded-lg sm:rounded-xl" value={filterYear} onChange={(e) => setFilterYear(e.target.value)}>
                <option value="All">All Years</option>
                <option value="2026">2026</option>
                <option value="2025">2025</option>
                <option value="2024">2024</option>
              </select>

              <select className="input-field !min-h-0 py-1 sm:py-2 px-1.5 sm:px-3 shadow-sm text-xs sm:text-sm min-w-0 w-auto cursor-pointer rounded-lg sm:rounded-xl" value={filterSector} onChange={(e) => setFilterSector(e.target.value)}>
                <option value="All">All Sectors</option>
                {sectorData.map(s => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>

              <select className="input-field !min-h-0 py-1 sm:py-2 px-1.5 sm:px-3 shadow-sm text-xs sm:text-sm min-w-0 w-auto cursor-pointer rounded-lg sm:rounded-xl" value={filterCity} onChange={(e) => setFilterCity(e.target.value)}>
                <option value="All">All Cities</option>
                {cityData.slice(0, 10).map(c => (
                  <option key={c.name} value={c.name}>{c.name}</option>
                ))}
              </select>

              <select
                className="input-field !min-h-0 py-1 sm:py-2 px-1.5 sm:px-3 shadow-sm text-xs sm:text-sm min-w-0 w-auto cursor-pointer rounded-lg sm:rounded-xl"
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'All') {
                    setFilterAmountMin(0);
                    setFilterAmountMax(Infinity);
                  } else if (val === '0-1M') {
                    setFilterAmountMin(0);
                    setFilterAmountMax(1e6);
                  } else if (val === '1M-10M') {
                    setFilterAmountMin(1e6);
                    setFilterAmountMax(10e6);
                  } else if (val === '10M-50M') {
                    setFilterAmountMin(10e6);
                    setFilterAmountMax(50e6);
                  } else if (val === '50M+') {
                    setFilterAmountMin(50e6);
                    setFilterAmountMax(Infinity);
                  }
                }}
              >
                <option value="All">All Amounts</option>
                <option value="0-1M">$0 - $1M</option>
                <option value="1M-10M">$1M - $10M</option>
                <option value="10M-50M">$10M - $50M</option>
                <option value="50M+">$50M+</option>
              </select>
            </div>
          </div>
        </div>
        
        <div className="overflow-x-auto relative">
          <table className="w-full sm:min-w-[900px] text-left font-jakarta">
            <thead className="bg-gray-50 dark:bg-gray-800/50 text-xs uppercase text-gray-500 font-semibold border-b border-gray-100 dark:border-gray-800">
              <tr>
                <th className="px-3 sm:px-6 py-2.5 sm:py-4">Startup</th>
                <th className="px-2 sm:px-6 py-2.5 sm:py-4">Round</th>
                <th className="px-2 sm:px-6 py-2.5 sm:py-4">Amount</th>
                <th className="px-6 py-4 hidden xl:table-cell">Sector</th>
                <th className="px-6 py-4 hidden sm:table-cell">Lead Investors</th>
                <th className="px-6 py-4 hidden lg:table-cell">Other Investors</th>
                <th className="px-6 py-4 hidden xl:table-cell">Trend</th>
                <th className="px-6 py-4 hidden md:table-cell">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {(user ? filteredData.slice(0, visibleRows) : filteredData.slice(0, FREE_ROWS_LIMIT)).map((row) => {
                const sector = row.startupCategory || 'Other';
                const trend = getTrendSignal(row);
                
                return (
                  <tr key={row.id} className={`transition-colors ${topDeals.has(row.id) ? 'bg-amber-50/30 hover:bg-amber-50/60 dark:bg-amber-900/5 dark:hover:bg-amber-900/10' : 'hover:bg-gray-50/50 dark:hover:bg-gray-800/20'}`}>
                    <td className="px-3 sm:px-6 py-3 sm:py-4">
                      <div className="flex items-center gap-2 sm:gap-3">
                        {row.startupLogoUrl ? (
                          <img src={row.startupLogoUrl} alt={`${row.startupName} logo`} className="w-6 h-6 sm:w-8 sm:h-8 rounded-md sm:rounded-lg object-contain bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 flex-shrink-0" />
                        ) : (
                          <div className="w-6 h-6 sm:w-8 sm:h-8 rounded-md sm:rounded-lg bg-brand/10 flex items-center justify-center flex-shrink-0">
                            <span className="text-xs font-bold text-brand"><CompanyMark /></span>
                          </div>
                        )}
                        <div className="min-w-0">
                          <a href={`/startups/${row.startupSlug}`} className="font-sora font-bold text-xs sm:text-sm text-navy dark:text-white hover:text-brand transition-colors block whitespace-nowrap">
                            {row.startupName}
                            {topDeals.has(row.id) && (
                              <span className="ml-1.5 px-1 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300 align-middle">FEATURED</span>
                            )}
                          </a>
                          <div className="flex items-center gap-1.5 sm:gap-2 mt-0.5 sm:mt-1">
                            <span className="text-xs bg-gray-100 dark:bg-gray-800 text-gray-500 px-1.5 sm:px-2 py-0.5 rounded-full inline-block font-semibold">
                              AI Startup
                            </span>
                            {row.headquartersCity && (
                              <span className="text-xs text-gray-400 flex items-center gap-0.5">
                                <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3" />{row.headquartersCity}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 sm:px-6 py-3 sm:py-4">
                      {row.slug ? (
                        <a href={`/funding/${row.slug}`} title={`${row.startupName} ${roundLabel(row.roundType)} details`} className={`text-xs font-bold ${stageTone(row.roundType)} px-2 py-0.5 rounded-full whitespace-nowrap hover:underline`}>{roundLabel(row.roundType)}</a>
                      ) : (
                        <span className={`text-xs font-bold ${stageTone(row.roundType)} px-2 py-0.5 rounded-full whitespace-nowrap`}>{roundLabel(row.roundType)}</span>
                      )}
                    </td>
                    <td className="px-2 sm:px-6 py-3 sm:py-4">
                      <span className="font-sora font-extrabold text-xs sm:text-sm text-brand block">
                        {formatAmount(row)}
                      </span>
                    </td>
                    <td className="px-6 py-4 hidden xl:table-cell">
                      <span className="text-xs font-semibold bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 px-2 py-0.5 rounded-full whitespace-nowrap">
                        {sector}
                      </span>
                    </td>
                    <td className="px-6 py-4 hidden sm:table-cell text-xs text-gray-500">
                      <div className="max-w-[150px] flex flex-wrap gap-1">
                        {row.leadInvestors && row.leadInvestors.length > 0 ? row.leadInvestors.map((inv: string, i: number) => (
                          <React.Fragment key={inv}>
                            <button onClick={() => setFilterInvestor(inv)} className="hover:text-brand hover:underline text-left truncate max-w-full">
                              {inv}
                            </button>
                            {i < row.leadInvestors.length - 1 && <span className="opacity-50">,</span>}
                          </React.Fragment>
                        )) : '-'}
                      </div>
                    </td>
                    <td className="px-6 py-4 hidden lg:table-cell text-xs text-gray-400">
                      <div className="max-w-[160px]">
                        {row.allInvestors && row.allInvestors.length > 0
                          ? row.allInvestors
                              .filter(inv => !row.leadInvestors.includes(inv))
                              .join(', ') || '—'
                          : '—'}
                      </div>
                    </td>
                    <td className="px-6 py-4 hidden xl:table-cell">
                      <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${trend.color}`}>
                        <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
                        {trend.label}
                      </span>
                    </td>
                    <td className="px-6 py-4 hidden md:table-cell text-xs text-gray-500 whitespace-nowrap">
                      {roundDate(row.announcedAt)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) ?? '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

        </div>
        {filteredData.length === 0 && (
          <div className="p-8 text-center text-gray-500 text-sm">No funding rounds matched your filters.</div>
        )}

        {/* Signed out: the first rows, then one plain row that asks for the rest. It opens the same popup card the
            tool and startup pages use ("Sign up to view unlimited ..."); nothing else on the page asks for sign-in. */}
        {!user && filteredData.length > FREE_ROWS_LIMIT && (
          <button
            type="button"
            onClick={() => setAskSignup(true)}
            className="w-full min-h-[44px] py-3 text-sm font-semibold text-brand bg-gray-50 dark:bg-gray-800/40 hover:text-brand-600 transition-colors font-jakarta border-t border-gray-100 dark:border-gray-800"
          >
            See all {filteredData.length} rounds
          </button>
        )}
        {askSignup && !user && (
          <SignupCard
            things="funding rounds"
            lines={FUNDING_SIGNUP_LINES}
            onClose={() => setAskSignup(false)}
          />
        )}

        {/* See More */}
        {user && visibleRows < filteredData.length && (
          <button
            onClick={() => setVisibleRows(v => v + ROWS_PER_PAGE)}
            className="w-full py-3 text-sm font-semibold text-brand bg-gray-50 dark:bg-gray-800/40 hover:text-brand-600 transition-colors font-jakarta border-t border-gray-100 dark:border-gray-800"
          >
            See more · {filteredData.length - visibleRows} remaining
          </button>
        )}
      </div>

      {/* Downloads after the data: people want the file once they've seen what's in it. */}
      <FundingDownloads />

      {/* Most active investors: one plain card, four columns split by thin lines. No boxes inside boxes. */}
      {topInvestors.length > 0 && (
      <section aria-labelledby="funding-investors" className="rounded-[18px] border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <div className="p-4 sm:p-6">
          <h2 id="funding-investors" className="font-sora text-[17px] font-extrabold leading-tight tracking-[-0.01em] text-navy dark:text-white sm:text-lg">
            Most active investors in {scope === 'india' ? 'Indian ' : ''}AI startups ({new Date().getFullYear()})
          </h2>
          <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta sm:text-sm">Ranked by the number of rounds they led.</p>
        </div>

        <ol className="grid grid-cols-2 border-t border-gray-100 dark:border-gray-800 lg:grid-cols-4">
          {topInvestors.slice(0, 4).map((investor, idx) => {
            // The investor's two largest rounds
            const investorDeals = data
              .filter(d => d.leadInvestors?.includes(investor.name))
              .sort((a, b) => getAmountForSort(b) - getAmountForSort(a))
              .slice(0, 2);
            const totalAmount = investor.totalAmount;
            const displayAmount = totalAmount >= 1e9
              ? `$${(totalAmount / 1e9).toFixed(1)}B`
              : totalAmount >= 1e6
                ? `$${Math.round(totalAmount / 1e6)}M`
                : `$${Math.round(totalAmount / 1e3)}K`;

            return (
              <li key={investor.name} className={`flex min-w-0 flex-col border-gray-100 p-4 dark:border-gray-800 sm:p-6 ${idx % 2 === 0 ? 'border-r' : 'lg:border-r'} ${idx === 3 ? 'lg:border-r-0' : ''} ${idx < 2 ? 'border-b lg:border-b-0' : ''}`}>
                <span className="text-xs font-semibold tabular-nums text-gray-400 dark:text-gray-500 font-jakarta">{String(idx + 1).padStart(2, '0')}</span>
                <h3 className="mt-1.5 font-sora text-[15px] font-bold leading-snug text-navy dark:text-white line-clamp-2">{investor.name}</h3>
                <p className="mt-1 text-[13px] text-gray-500 dark:text-gray-400 font-jakarta">
                  <span className="font-bold tabular-nums text-navy dark:text-white">{investor.deals}</span> {investor.deals === 1 ? 'deal' : 'deals'}
                  {totalAmount >= 1e6 && <> · {displayAmount} total</>}
                </p>

                {investorDeals.length > 0 && (
                  <ul className="mt-4 hidden divide-y divide-gray-100 text-[13px] dark:divide-gray-800 font-jakarta sm:block">
                    {investorDeals.map((deal, dealIdx) => (
                      <li key={dealIdx} className="py-2">
                        <span className="block truncate font-semibold text-navy dark:text-white">{deal.startupName}</span>
                        <span className="block truncate text-xs text-gray-500 dark:text-gray-400">{roundLabel(deal.roundType)} · {formatAmount(deal)}</span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  onClick={() => { setFilterInvestor(investor.name); document.getElementById('funding-rounds-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                  className="mt-auto inline-flex min-h-[44px] items-center self-start pt-3 text-[13px] font-bold text-navy underline decoration-gray-300 underline-offset-4 transition-colors hover:decoration-navy focus:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:text-white dark:decoration-gray-600 dark:hover:decoration-white sm:min-h-0"
                >
                  View deals
                </button>
              </li>
            );
          })}
        </ol>
      </section>
      )}
    </div>
  );
}
