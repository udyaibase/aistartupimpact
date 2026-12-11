"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { IndianRupee, MapPin, Building2, Calendar, TrendingUp, Users, Map as MapIcon, Lock, Download, ArrowRight } from 'lucide-react';
import { useUser } from '@/components/UserProvider';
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
  const { user, signIn } = useUser();
  // India-first: Indian startups by default, everything with the Global switch. Kept in the URL (?scope=global)
  // so a view can be shared; read after load so the cached page stays the same for everyone.
  const [scope, setScope] = useState<Scope>('india');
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

  // Calculate deal count growth YoY
  const dealCountGrowth = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const currentYearDeals = data.filter(d => new Date(d.announcedAt).getFullYear() === currentYear).length;
    const lastYearDeals = data.filter(d => new Date(d.announcedAt).getFullYear() === currentYear - 1).length;
    
    if (lastYearDeals === 0) return null;
    return ((currentYearDeals - lastYearDeals) / lastYearDeals * 100).toFixed(0);
  }, [data]);

  // Compute Total Capital Raised
  const totalRaisedUsd = useMemo(() => {
    return data.reduce((acc, curr) => acc + (Number(curr.amountUsd || 0) / 100), 0);
  }, [data]);

  const totalDisplay = totalRaisedUsd >= 1e9
    ? `$${(totalRaisedUsd / 1e9).toFixed(1)}B`
    : `$${(totalRaisedUsd / 1e6).toFixed(0)}M`;

  // Calculate YoY growth
  const yoyGrowth = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const currentYearData = data.filter(d => new Date(d.announcedAt).getFullYear() === currentYear);
    const lastYearData = data.filter(d => new Date(d.announcedAt).getFullYear() === currentYear - 1);
    
    const currentTotal = currentYearData.reduce((acc, curr) => acc + (Number(curr.amountUsd || 0) / 100), 0);
    const lastTotal = lastYearData.reduce((acc, curr) => acc + (Number(curr.amountUsd || 0) / 100), 0);
    
    if (lastTotal === 0) return null;
    return ((currentTotal - lastTotal) / lastTotal * 100).toFixed(0);
  }, [data]);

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
  const stageData = useMemo(() => {
    const map = new Map<string, number>();
    data.forEach(d => {
      let stage = 'Other';
      const lr = d.roundType.toLowerCase();
      if (lr.includes('seed')) stage = 'Seed';
      else if (lr.includes('series a')) stage = 'Series A';
      else if (lr.includes('series b')) stage = 'Series B';
      else if (lr.includes('series c') || lr.includes('series d')) stage = 'Late Stage';
      map.set(stage, (map.get(stage) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value })).filter(v => v.value > 0);
  }, [data]);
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
      {/* India / Global switch */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div role="tablist" aria-label="Funding data scope" className="inline-flex self-center sm:self-auto rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-1 shadow-sm">
          {([['india', `India · ${indiaCount}`], ['global', `Global · ${allRounds.length}`]] as const).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={scope === key}
              onClick={() => changeScope(key)}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold font-jakarta transition-colors ${scope === key ? 'bg-brand text-white shadow' : 'text-gray-600 dark:text-gray-300 hover:text-navy dark:hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-center sm:text-left text-xs text-gray-500 dark:text-gray-400 font-jakarta">
          {scope === 'india' ? 'Startups headquartered in India.' : 'All AI startups we track, including Indian-founded startups based abroad.'}
        </p>
      </div>

      {/* Slim pointer; the full downloads block sits below the rounds table. */}
      <a href="#funding-data" className="group -mt-2 sm:-mt-4 inline-flex items-center gap-1.5 text-xs sm:text-sm font-jakarta text-gray-600 dark:text-gray-300 hover:text-brand">
        <Download className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand" aria-hidden />
        Get the data: <span className="font-semibold text-brand">free PDF snapshot or full Excel dataset</span>
        <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-brand transition-transform group-hover:translate-x-0.5" aria-hidden />
      </a>

      {/* Top Stats Cards - Redesigned with Trend Deltas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
        {/* Total Capital Raised */}
        <div className="card p-3 sm:p-6 bg-gradient-to-br from-brand-50 to-white dark:from-brand-900/20 dark:to-gray-900">
          <div className="text-xs uppercase tracking-wide text-gray-500 font-jakarta font-semibold mb-1 sm:mb-3">
            Total Capital Raised
          </div>
          <div className="font-sora font-extrabold text-lg sm:text-4xl text-navy dark:text-white mb-0.5 sm:mb-2">
            {totalDisplay}+
          </div>
          {yoyGrowth && (
            <div className={`text-xs sm:text-sm font-semibold ${Number(yoyGrowth) > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {Number(yoyGrowth) > 0 ? '↑' : '↓'} {Math.abs(Number(yoyGrowth))}% vs {new Date().getFullYear() - 1}
            </div>
          )}
        </div>

        {/* Total Deals */}
        <div className="card p-3 sm:p-6">
          <div className="text-xs uppercase tracking-wide text-gray-500 font-jakarta font-semibold mb-1 sm:mb-3">
            AI-only deals tracked
          </div>
          <div className="font-sora font-extrabold text-lg sm:text-4xl text-navy dark:text-white mb-0.5 sm:mb-2">
            {data.length}
          </div>
          {dealCountGrowth && (
            <div className={`text-xs sm:text-sm font-semibold ${Number(dealCountGrowth) > 0 ? 'text-green-600' : 'text-red-600'}`}>
              {Number(dealCountGrowth) > 0 ? '↑' : '↓'} {Math.abs(Number(dealCountGrowth))}% YoY
            </div>
          )}
          {!dealCountGrowth && (
            <div className="text-xs sm:text-sm text-gray-500">
              <a href="/submit-tool" className="text-brand hover:underline font-medium">Submit yours →</a>
            </div>
          )}
        </div>

        {/* Largest Single Round */}
        {largestRound && (
          <div className="card p-3 sm:p-6 bg-gradient-to-br from-green-50 to-white dark:from-green-900/20 dark:to-gray-900">
            <div className="text-xs uppercase tracking-wide text-gray-500 font-jakarta font-semibold mb-1 sm:mb-3">
              Largest Round
            </div>
            <div className="font-sora font-extrabold text-lg sm:text-4xl text-navy dark:text-white mb-0.5 sm:mb-2">
              {largestRound.amount}
            </div>
            <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 truncate">
              {largestRound.startup} · {largestRound.date}
            </div>
          </div>
        )}

        {/* YTD Period */}
        <div className="card p-3 sm:p-6">
          <div className="text-xs uppercase tracking-wide text-gray-500 font-jakarta font-semibold mb-1 sm:mb-3">
            {ytdStats.label}
          </div>
          <div className="font-sora font-extrabold text-lg sm:text-4xl text-navy dark:text-white mb-0.5 sm:mb-2">
            {ytdStats.display}+
          </div>
          <div className="text-xs sm:text-sm text-gray-500">
            {ytdStats.deals} deals · Updated daily
          </div>
        </div>
      </div>

      {/* Sector Breakdown */}
      <div className="card p-4 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-6">
          <Building2 className="w-4 h-4 sm:w-5 sm:h-5 text-brand" />
          <h2 className="section-title">AI startup funding by sector {where}</h2>
        </div>
        <div className="space-y-2.5 sm:space-y-3">
          {sectorData.map((sector, idx) => {
            const maxAmount = sectorData[0]?.amount || 1;
            const percentage = (sector.amount / maxAmount) * 100;
            return (
              <div key={sector.name}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300">{sector.name}</span>
                  <span className="text-xs text-gray-500">{sector.count} deals • ${(sector.amount / 1e6).toFixed(1)}M</span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-2 sm:h-2.5">
                  <div
                    className="bg-brand h-2 sm:h-2.5 rounded-full transition-all duration-500"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>



      {/* City Distribution */}
      <div className="card p-4 sm:p-6">
        <div className="flex items-center gap-2 sm:gap-3 mb-3 sm:mb-6">
          <MapIcon className="w-4 h-4 sm:w-5 sm:h-5 text-brand" />
          <h2 className="section-title">AI startup funding by city {scope === 'india' ? 'in India' : ''}</h2>
        </div>
        <div className="space-y-2.5 sm:space-y-3">
          {cityData.slice(0, 10).map((city, idx) => {
            const maxAmount = cityData[0]?.amount || 1;
            const percentage = (city.amount / maxAmount) * 100;
            return (
              <div key={city.name}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-brand" />
                    <span className="text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300">{city.name}</span>
                  </div>
                  <span className="text-xs text-gray-500">{city.count} startups • ${(city.amount / 1e6).toFixed(1)}M</span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-800 rounded-full h-1.5 sm:h-2">
                  <div
                    className="bg-gradient-to-r from-green-500 to-emerald-500 h-1.5 sm:h-2 rounded-full transition-all duration-500"
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Embedded Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-8">
        <div className="card p-4 sm:p-6 lg:col-span-2">
          <h2 className="section-title mb-3 sm:mb-6">AI funding trends {where} (last 12 months)</h2>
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

        <div className="card p-4 sm:p-6 lg:self-start">
          <h2 className="section-title mb-3 sm:mb-6 lg:mb-2">AI funding rounds by stage</h2>
          <div className="h-60 sm:h-72 lg:h-60 w-full flex flex-col items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 20, right: 24, bottom: 20, left: 24 }}>
                <Pie 
                  data={stageData} 
                  cx="50%" 
                  cy="50%" 
                  innerRadius={50} 
                  outerRadius={70} 
                  paddingAngle={4} 
                  stroke="none"
                  dataKey="value"
                  label={({ name, percent }) => percent ? `${(percent * 100).toFixed(0)}%` : ''}
                  labelLine={false}
                >
                  {stageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} stroke="none" />
                  ))}
                </Pie>
                <Tooltip 
                  {...TOOLTIP_STYLE} 
                  formatter={(value: any, name: any, props: any) => {
                    const total = stageData.reduce((sum, entry) => sum + entry.value, 0);
                    const percent = ((value / total) * 100).toFixed(1);
                    return [`${value} deals (${percent}%)`, props.payload.name];
                  }} 
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-x-3 sm:gap-x-4 gap-y-1.5 sm:gap-y-2 justify-center mt-2 sm:mt-4 lg:mt-1">
            {stageData.map((entry, index) => {
              const total = stageData.reduce((sum, e) => sum + e.value, 0);
              const percent = ((entry.value / total) * 100).toFixed(0);
              return (
                <div key={entry.name} className="flex items-center gap-1 sm:gap-1.5 text-xs text-gray-500 font-jakarta whitespace-nowrap">
                  <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[index % PIE_COLORS.length] }} />
                  {entry.name} <span className="text-gray-400 font-medium">({entry.value} • {percent}%)</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Filterable Table */}
      <div className="card overflow-hidden">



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
                            <span className="text-xs font-bold text-brand">{row.startupName?.charAt(0)}</span>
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
                        <a href={`/funding/${row.slug}`} title={`${row.startupName} ${roundLabel(row.roundType)} details`} className="text-xs font-semibold bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full whitespace-nowrap hover:underline">{roundLabel(row.roundType)}</a>
                      ) : (
                        <span className="text-xs font-semibold bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 px-2 py-0.5 rounded-full whitespace-nowrap">{roundLabel(row.roundType)}</span>
                      )}
                    </td>
                    <td className="px-2 sm:px-6 py-3 sm:py-4">
                      <span className="font-sora font-extrabold text-xs sm:text-sm text-brand block">
                        {formatAmount(row)}
                      </span>
                    </td>
                    <td className="px-6 py-4 hidden xl:table-cell">
                      <span className="text-xs font-semibold bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-400 px-2 py-0.5 rounded-full whitespace-nowrap">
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

          {/* Gradient fade on last visible rows for non-authenticated users */}
          {!user && filteredData.length > FREE_ROWS_LIMIT && (
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-gray-900 dark:via-gray-900/80 dark:to-transparent" />
          )}
        </div>
        {filteredData.length === 0 && (
          <div className="p-8 text-center text-gray-500 text-sm">No funding rounds matched your filters.</div>
        )}

        {/* Sign-in CTA for non-authenticated users */}
        {!user && filteredData.length > FREE_ROWS_LIMIT && (
          <div className="border-t border-gray-100 dark:border-gray-800 bg-gradient-to-b from-gray-50/80 to-white dark:from-gray-800/40 dark:to-gray-900 px-3 sm:px-6 py-4 sm:py-10 text-center">
            <div className="max-w-md mx-auto">
              <div className="w-8 h-8 sm:w-14 sm:h-14 bg-brand/10 rounded-full flex items-center justify-center mx-auto mb-2 sm:mb-4">
                <Lock className="w-3.5 h-3.5 sm:w-6 sm:h-6 text-brand" />
              </div>
              <h3 className="font-sora font-bold text-sm sm:text-lg text-navy dark:text-white mb-1 sm:mb-2">
                Sign in to see all {filteredData.length} rounds
              </h3>
              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mb-3 sm:mb-6 font-jakarta leading-relaxed">
                Unlock the full funding table with filters, investor details, and trend signals.
              </p>
              <button
                onClick={() => signIn('/funding')}
                className="inline-flex items-center justify-center bg-brand hover:bg-brand-600 text-white font-bold font-jakarta rounded-lg sm:rounded-xl transition-all px-4 sm:px-10 py-1.5 sm:py-3 text-xs sm:text-sm mb-2 sm:mb-4"
              >
                Sign In — It&apos;s Free
              </button>
              <p className="text-xs text-gray-400 dark:text-gray-500 font-jakarta">
                No credit card · Google sign-in · 5 seconds
              </p>
            </div>
          </div>
        )}

        {/* See More */}
        {user && visibleRows < filteredData.length && (
          <button
            onClick={() => setVisibleRows(v => v + ROWS_PER_PAGE)}
            className="w-full py-3 text-sm font-semibold text-brand bg-gradient-to-t from-gray-50 to-white dark:from-gray-800/50 dark:to-gray-900 hover:text-brand-600 transition-colors font-jakarta border-t border-gray-100 dark:border-gray-800"
          >
            See more · {filteredData.length - visibleRows} remaining
          </button>
        )}
      </div>

      {/* Downloads after the data: people want the file once they've seen what's in it. */}
      <FundingDownloads />

      {/* Most Active Investors in Indian AI */}
      {topInvestors.length > 0 && (
      <div className="card p-4 sm:p-8">
        <h2 className="font-sora font-bold text-sm sm:text-2xl mb-3 sm:mb-8 text-navy dark:text-white">
          Most active investors in {scope === 'india' ? 'Indian ' : ''}AI startups ({new Date().getFullYear()})
        </h2>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-6">
          {topInvestors.slice(0, 8).map((investor, idx) => {
            // Get portfolio companies and their deal info for this investor
            const investorDeals = data
              .filter(d => d.leadInvestors?.includes(investor.name))
              .sort((a, b) => getAmountForSort(b) - getAmountForSort(a))
              .slice(0, 2);
            
            // Format total amount for display
            const totalAmount = investor.totalAmount;
            const displayAmount = totalAmount >= 1e9 
              ? `$${(totalAmount / 1e9).toFixed(1)}B` 
              : totalAmount >= 1e6 
                ? `$${Math.round(totalAmount / 1e6)}M`
                : `$${Math.round(totalAmount / 1e3)}K`;
            
            return (
              <div key={investor.name} className="bg-gray-50 dark:bg-gray-800/50 rounded-lg sm:rounded-xl p-3 sm:p-6 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors border border-gray-200 dark:border-gray-700">
                <div className="mb-2 sm:mb-4">
                  <h3 className="font-sora font-bold text-sm sm:text-lg leading-snug text-navy dark:text-white mb-1 sm:mb-2 line-clamp-2">
                    {investor.name}
                  </h3>
                  <div className="text-xs sm:text-sm text-gray-600 dark:text-gray-400 mb-0.5 sm:mb-1">
                    <span className="font-semibold text-brand">{investor.deals}</span> AI deals
                  </div>
                  {totalAmount >= 1e6 && (
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {displayAmount} total
                    </div>
                  )}
                </div>

                <div className="mb-2 sm:mb-4 hidden sm:block">
                  <div className="space-y-1.5">
                    {investorDeals.length > 0 ? (
                      investorDeals.map((deal, dealIdx) => (
                        <div key={dealIdx} className="text-sm">
                          <div className="font-medium text-gray-700 dark:text-gray-300">
                            {deal.startupName}
                          </div>
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            {deal.roundType} · {formatAmount(deal)}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="text-sm text-gray-500 dark:text-gray-400">
                        Portfolio companies
                      </div>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => setFilterInvestor(investor.name)}
                  className="text-xs sm:text-sm font-semibold text-brand hover:text-brand-600 transition-colors flex items-center gap-1 w-full justify-center py-1.5 sm:py-2 px-2 sm:px-3 rounded-md sm:rounded-lg border border-brand/20 hover:border-brand/40 hover:bg-brand/5"
                >
                  View deals →
                </button>
              </div>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
