'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import IntentLink from '@/components/IntentLink';
import Image from 'next/image';
import { Search, Building2, MapPin, X, Loader2, SlidersHorizontal, ChevronDown, ChevronUp, ArrowUpDown, ChevronLeft, ChevronRight, TrendingUp, Sparkles, LayoutGrid, List, Users } from 'lucide-react';
import { useRouter, usePathname } from 'next/navigation';
import { useListRestore } from '@/hooks/useListRestore';
import { VerifiedBadge } from './VerifiedBadge';
import { useHeadroomBar } from '@/hooks/useHeadroomBar';
import SmartSearchBox, { type SearchSuggestion } from './search/SmartSearchBox';
import { removeChipFromQuery } from '@/lib/search/understand';
import BottomSheet from './ui/BottomSheet';
import FilterList from './ui/FilterList';
import type { DirectoryFacets, FacetKey, SearchUnderstanding } from '@/lib/startups/directory';
import { AI_ROLES, aiRoleName, currentSectorName, sectorShortLabel } from '@udyaibase/utils/startup-sectors';
import StartupFilterSidebar, { type SidebarGroup } from './startups/StartupFilterSidebar';

interface Startup {
  id: string; name: string; slug: string; tagline: string;
  logoUrl?: string; stage: string; headquartersCity?: string;
  isFeatured: boolean; totalUsd: number; isVerified?: boolean;
  employeeCount?: number; foundedYear?: number; category?: string; subSector?: string | null;
  businessType?: string; founders?: string[] | string;
  status?: string;
}

const STAGES = [
  { value: '', label: 'All Stages' },
  { value: 'BOOTSTRAPPED', label: 'Bootstrapped' },
  { value: 'IDEA', label: 'Idea' },
  { value: 'PRE_SEED', label: 'Pre-Seed' },
  { value: 'SEED', label: 'Seed' },
  { value: 'PRE_SERIES_A', label: 'Pre-Series A' },
  { value: 'SERIES_A', label: 'Series A' },
  { value: 'PRE_SERIES_B', label: 'Pre-Series B' },
  { value: 'SERIES_B', label: 'Series B' },
  { value: 'PRE_SERIES_C', label: 'Pre-Series C' },
  { value: 'SERIES_C', label: 'Series C' },
  { value: 'PRE_SERIES_D', label: 'Pre-Series D' },
  { value: 'SERIES_D', label: 'Series D' },
  { value: 'SERIES_E', label: 'Series E' },
  { value: 'SERIES_F', label: 'Series F' },
  { value: 'SERIES_G', label: 'Series G' },
  { value: 'SERIES_I', label: 'Series I' },
  { value: 'SERIES_J', label: 'Series J' },
  { value: 'GROWTH', label: 'Growth' },
  { value: 'PUBLIC', label: 'Public' },
];

const BUSINESS_TYPES = [
  { value: '', label: 'All Models' },
  { value: 'B2B', label: 'B2B' },
  { value: 'B2C', label: 'B2C' },
  { value: 'B2B2C', label: 'B2B2C' },
  { value: 'B2G', label: 'B2G' },
  { value: 'D2C', label: 'D2C' },
  { value: 'Platform', label: 'Platform' },
  { value: 'Marketplace', label: 'Marketplace' },
  { value: 'API-First', label: 'API-First' },
  { value: 'Open Core', label: 'Open Core' },
  { value: 'Infrastructure', label: 'Infrastructure' },
];

const STATUSES = [
  { value: '', label: 'All Statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'PUBLIC', label: 'Public' },
  { value: 'ACQUIRED', label: 'Acquired' },
  { value: 'INACTIVE', label: 'Inactive' },
];

const EMPLOYEE_RANGES = [
  { value: '', label: 'All Team Sizes' },
  { value: '1-10', label: '1 - 10 employees' },
  { value: '11-50', label: '11 - 50 employees' },
  { value: '51-200', label: '51 - 200 employees' },
  { value: '201-500', label: '201 - 500 employees' },
  { value: '500+', label: '500+ employees' },
];

const COUNTRIES = [
  { value: '', label: 'All Countries' },
  { value: 'India', label: 'India' },
  { value: 'International', label: 'International' },
];

const SORT_OPTIONS = [
  { value: '', label: 'Default' },
  { value: 'newest', label: 'Newest First' },
  { value: 'funded', label: 'Most Funded' },
  { value: 'team', label: 'Largest Team' },
  { value: 'az', label: 'A → Z' },
];

const ITEMS_PER_PAGE = 30;

function formatUsd(usd: number) {
  if (!usd || usd === 0) return null;
  if (usd >= 1e9) return `$${(usd / 1e9).toFixed(1)}B`;
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(0)}M`;
  return `$${(usd / 1e3).toFixed(0)}K`;
}

function stageLabel(s: string) {
  return STAGES.find(x => x.value === s)?.label || s?.replace(/_/g, ' ') || '';
}

function isNewStartup(foundedYear?: number) {
  return foundedYear && foundedYear >= 2025;
}

type Funding = '' | 'funded' | 'unfunded';
interface FundingCounts { all: number; funded: number; unfunded: number }

const FUNDING_OPTIONS: { value: Funding; label: string; key: keyof FundingCounts }[] = [
  { value: '', label: 'All', key: 'all' },
  { value: 'funded', label: 'Funded', key: 'funded' },
  { value: 'unfunded', label: 'Not funded', key: 'unfunded' },
];

interface Props {
  initialStartups: Startup[];
  initialTotal: number;
  initialCounts: FundingCounts;
  initialUnderstood?: SearchUnderstanding | null;
  initialFunding?: Funding | null;
  /** Counts for the desktop filter sidebar. */
  initialFacets?: DirectoryFacets | null;
  cities: string[];
}

const STARTUP_EXAMPLES = [
  'Funded fintech startups in Bangalore',
  'AI for doctors and hospitals',
  'Seed stage edtech startups',
  'Voice AI startups in India',
  'Startups helping farmers',
  'B2B SaaS companies in Mumbai',
];

export default function StartupSearch({ initialStartups, initialTotal, initialCounts, initialUnderstood, initialFunding, initialFacets, cities }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  // The page is cached without filters; filters in the URL are applied after mount (see the effect below the search).
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('');
  const [category, setCategoryOnly] = useState('');
  // A sub-sector belongs to one sector, so choosing another sector clears it.
  const [sub, setSub] = useState('');
  const setCategory = useCallback((v: string) => { setCategoryOnly(v); setSub(''); }, []);
  const [role, setRole] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [status, setStatus] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [employeeRange, setEmployeeRange] = useState('');
  const [sort, setSort] = useState('');
  const [funding, setFunding] = useState<Funding | 'all'>('');
  const [listReady, setListReady] = useState(false);
  const loadFromUrl = useRef(false);
  const lastSearchedQuery = useRef('');
  const [counts, setCounts] = useState<FundingCounts>(initialCounts);
  const [facets, setFacets] = useState<DirectoryFacets | null>(initialFacets ?? null);
  // The sectors in use, biggest first, from the directory itself: never a list written here, which would go stale
  // the day a sector is renamed.
  const sectors = useMemo(() => (initialFacets?.category ?? []).map((c) => c.value), [initialFacets]);
  const subOptions = useMemo(() => (facets?.sub ?? []).map((c) => ({ value: c.value, label: c.label ?? c.value })), [facets]);
  // Remembered, so the chosen sub-sector keeps its name while new counts load.
  const subNames = useRef(new Map<string, string>());
  for (const o of subOptions) subNames.current.set(o.value, o.label);
  const subLabel = (v: string) => subNames.current.get(v) ?? v.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const [appliedFunding, setAppliedFunding] = useState<Funding>(initialFunding ?? '');

  const [startups, setStartups] = useState<Startup[]>(initialStartups);
  const [total, setTotal] = useState(initialTotal);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchOpen, setSearchOpen] = useState(false);
  const [understood, setUnderstood] = useState<SearchUnderstanding | null>(initialUnderstood ?? null);
  // Page 1 came back relaxed (filters read from the text matched nothing): later pages must ask for the same.
  const relaxedRef = useRef(!!initialUnderstood?.relaxed);
  const categoryScrollerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const wasDragged = useRef(false);
  const dragStartX = useRef(0);
  const scrollStartX = useRef(0);
  const [sectorOverflow, setSectorOverflow] = useState({ left: false, right: false });

  // Track whether the sector pill row can scroll further in either direction
  const updateSectorOverflow = useCallback(() => {
    const el = categoryScrollerRef.current;
    if (!el) return;
    setSectorOverflow({
      left: el.scrollLeft > 4,
      right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);

  useEffect(() => {
    updateSectorOverflow();
    window.addEventListener('resize', updateSectorOverflow);
    return () => window.removeEventListener('resize', updateSectorOverflow);
  }, [updateSectorOverflow]);

  const scrollSectors = (dir: 1 | -1) => {
    const el = categoryScrollerRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.7, behavior: 'smooth' });
  };

  const hasUserInteracted = useRef(false);
  const debounceRef = useRef<NodeJS.Timeout>(undefined);

  // Top live results double as quick-jump suggestions under the search box.
  const suggestions = useMemo<SearchSuggestion[]>(() => {
    if (!query.trim() || loading) return [];
    return startups.slice(0, 5).map(s => ({
      key: s.id,
      title: s.name,
      subtitle: [s.category && sectorShortLabel(s.category), s.headquartersCity].filter(Boolean).join(' · ') || s.tagline,
      logoUrl: s.logoUrl,
      href: `/startups/${s.slug}`,
    }));
  }, [query, loading, startups]);

  // A funding word in the search text ("funded fintech…") selects that funding option; "All" then overrides it.
  const textFunding = understood?.chips.some(c => c.kind === 'funding') ? appliedFunding : null;
  const shownFunding: Funding = funding === 'all' ? '' : (funding || textFunding || '');

  // Everything that decides which startups match, in URL-param form. Sent to the API and mirrored into the page URL.
  const filterParams = useMemo(() => {
    const params = new URLSearchParams();
    const entries: [string, string][] = [
      ['q', query], ['stage', stage], ['category', category], ['sub', sub], ['role', role], ['businessType', businessType], ['status', status],
      ['city', city], ['country', country], ['employeeRange', employeeRange], ['funding', funding], ['sort', sort],
    ];
    for (const [k, v] of entries) if (v) params.set(k, v);
    return params.toString();
  }, [query, stage, category, sub, role, businessType, status, city, country, employeeRange, funding, sort]);

  // Only the newest request may update the list: rapid toggling must never show an older answer.
  const requestRef = useRef<AbortController | null>(null);

  const fetchPage = useCallback(async (page: number) => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    const params = new URLSearchParams(filterParams);
    params.set('limit', String(ITEMS_PER_PAGE));
    params.set('page', String(page));
    if (page > 1 && relaxedRef.current) params.set('relax', '1');
    if (page === 1) params.set('facets', '1');
    const res = await fetch(`/api/startups/search?${params}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`search ${res.status}`);
    return res.json() as Promise<{
      startups: Startup[]; total?: number; counts?: FundingCounts; facets?: DirectoryFacets;
      understood?: SearchUnderstanding | null; funding?: Funding | null;
    }>;
  }, [filterParams]);

  const loadMore = useCallback(async () => {
    if (loadingMore || loading) return;
    const nextPage = currentPage + 1;
    setLoadingMore(true);
    try {
      const data = await fetchPage(nextPage);
      setStartups(prev => [...prev, ...(data.startups || [])]);
      setCurrentPage(nextPage);
    } catch {
      // keep existing on error or when superseded
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, loading, currentPage, fetchPage]);

  // Fast debounced search — instant for filters, 150ms for typing
  useEffect(() => {
    const fromUrl = loadFromUrl.current;
    if (!hasUserInteracted.current && !fromUrl) return;
    loadFromUrl.current = false;
    clearTimeout(debounceRef.current);
    const isTyping = !fromUrl && query !== lastSearchedQuery.current;
    lastSearchedQuery.current = query;
    debounceRef.current = setTimeout(async () => {
      // Filters that came from the URL are already in it.
      if (!fromUrl) router.replace(filterParams ? `${pathname}?${filterParams}` : pathname, { scroll: false });
      setLoading(true);
      setCurrentPage(1);
      try {
        const data = await fetchPage(1);
        setStartups(data.startups || []);
        setTotal(data.total ?? 0);
        if (data.counts) setCounts(data.counts);
        setFacets(data.facets ?? null);
        setUnderstood(data.understood ?? null);
        relaxedRef.current = !!data.understood?.relaxed;
        setAppliedFunding(data.funding ?? '');
        setLoading(false);
      } catch (err) {
        // A newer request took over; it will clear the loading state.
        if ((err as Error)?.name !== 'AbortError') { setStartups([]); setTotal(0); setLoading(false); }
      } finally {
        if (fromUrl) setListReady(true);
      }
    }, isTyping ? 150 : 0);
    return () => clearTimeout(debounceRef.current);
    // query is read only to tell typing from filter clicks; filterParams already carries it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterParams, fetchPage, pathname, router]);

  // Apply filters from the URL once, after mount. The search effect above then loads their first page.
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const get = (k: string) => p.get(k) || '';
    const f = get('funding');
    const fromUrl = {
      q: get('q'), stage: get('stage'), category: currentSectorName(get('category')), sub: get('sub'), role: get('role'), businessType: get('businessType'), status: get('status'),
      city: get('city'), country: get('country'), employeeRange: get('employeeRange'), sort: get('sort'),
      funding: (f === 'funded' || f === 'unfunded' || f === 'all' ? f : '') as Funding | 'all',
    };
    if (!Object.values(fromUrl).some(Boolean)) { setListReady(true); return; }
    loadFromUrl.current = true;
    lastSearchedQuery.current = fromUrl.q;
    setQuery(fromUrl.q); setStage(fromUrl.stage); setCategory(fromUrl.category); setSub(fromUrl.sub); setRole(fromUrl.role); setBusinessType(fromUrl.businessType);
    setStatus(fromUrl.status); setCity(fromUrl.city); setCountry(fromUrl.country); setEmployeeRange(fromUrl.employeeRange);
    setSort(fromUrl.sort); setFunding(fromUrl.funding);
  }, []);

  useEffect(() => () => requestRef.current?.abort(), []);

  // Back from a profile (or a refresh) returns to the same spot: re-load the pages that were loaded, then scroll.
  const restorePages = useCallback(async (pages: number) => {
    for (let p = 2; p <= Math.min(pages, 20); p++) {
      const data = await fetchPage(p);
      setStartups(prev => [...prev, ...(data.startups || [])]);
      setCurrentPage(p);
      if (!data.startups?.length) break;
    }
  }, [fetchPage]);
  useListRestore('startups', filterParams, currentPage, restorePages, listReady);

  const handleFundingChange = (value: Funding) => {
    if (value === shownFunding) return;
    hasUserInteracted.current = true;
    setFunding(value === '' && textFunding ? 'all' : value);
  };

  const handleCategoryChange = (value: string) => {
    hasUserInteracted.current = true;
    setCategory(value);
    setCurrentPage(1);
  };

  const clearSearch = () => {
    hasUserInteracted.current = true;
    setQuery(''); setStage(''); setCategory(''); setRole(''); setBusinessType('');
    setStatus(''); setCity(''); setCountry(''); setEmployeeRange('');
    setFunding(''); setSort('');
    setCurrentPage(1);
  };

  const hasMore = startups.length < total;

  const activeFiltersCount = [
    stage,
    category,
    sub,
    role,
    businessType,
    status,
    city,
    country,
    employeeRange
  ].filter(Boolean).length;

  const getFilterLabel = (key: string, val: string) => {
    if (key === 'stage') return STAGES.find(x => x.value === val)?.label || val;
    if (key === 'sub') return subLabel(val);
    if (key === 'role') return aiRoleName(val) ?? val;
    if (key === 'businessType') return BUSINESS_TYPES.find(x => x.value === val)?.label || val;
    if (key === 'status') return STATUSES.find(x => x.value === val)?.label || val;
    if (key === 'employeeRange') return EMPLOYEE_RANGES.find(x => x.value === val)?.label || val;
    if (key === 'city') return `City: ${val}`;
    if (key === 'country') return `Country: ${val}`;
    return val;
  };

  const removeFilter = (key: string) => {
    hasUserInteracted.current = true;
    if (key === 'stage') setStage('');
    if (key === 'category') setCategory('');
    if (key === 'sub') setSub('');
    if (key === 'role') setRole('');
    if (key === 'businessType') setBusinessType('');
    if (key === 'status') setStatus('');
    if (key === 'city') setCity('');
    if (key === 'country') setCountry('');
    if (key === 'employeeRange') setEmployeeRange('');
    setCurrentPage(1);
  };

  const barAnchorRef = useRef<HTMLDivElement>(null);
  const bar = useHeadroomBar(barAnchorRef, showAdvanced || searchOpen || sheetOpen);
  const scrollToResults = bar.scrollToResults;

  // Desktop (1024px+): once the bar is stuck it folds to the search row while scrolling down, and opens again on a
  // deliberate scroll up, like /tools. The bar never changes size: the sector pills and the count row fade out, the
  // search row slides up into their place, and the background is clipped to that row. Only transform, opacity and
  // clip-path animate, so the page never moves and the bar can't shake. Phones and tablets hide the whole bar instead.
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setIsDesktop(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  useEffect(() => { if (isDesktop) setShowAdvanced(false); }, [isDesktop]);
  const compact = isDesktop && bar.stuck && !bar.scrollingUp && !showAdvanced && !searchOpen;
  const barRef = useRef<HTMLDivElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const searchRowRef = useRef<HTMLDivElement>(null);
  const [fold, setFold] = useState<{ lift: number; clip: number } | null>(null);
  const compactRef = useRef(compact);
  compactRef.current = compact;
  useEffect(() => {
    const barEl = barRef.current;
    if (!barEl) return;
    // Measured in the open layout (transforms don't change sizes), so the folded position is exact.
    const measure = () => {
      if (compactRef.current) return;
      const p = pillsRef.current?.getBoundingClientRect();
      const s = searchRowRef.current?.getBoundingClientRect();
      if (!p || !s || !s.height) return;
      // Sectors live in the sidebar on desktop, so the bar has nothing to fold away.
      if (!p.height) { setFold(null); return; }
      const b = barEl.getBoundingClientRect();
      setFold({ lift: s.top - p.top, clip: Math.max(0, b.bottom - (p.top + s.height + 12)) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(barEl);
    return () => ro.disconnect();
  }, []);
  const folded = compact && !!fold;
  // The sidebar sticks just under the search bar, so it is never hidden behind it.
  const [barHeight, setBarHeight] = useState(140);
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBarHeight(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const FOLD = '320ms cubic-bezier(0.4, 0, 0.2, 1)';

  // A new search while the bar is stuck: bring the top of the fresh results under the bar instead of leaving the user mid-page.
  const prevFilterParams = useRef(filterParams);
  useEffect(() => {
    if (prevFilterParams.current === filterParams) return;
    prevFilterParams.current = filterParams;
    scrollToResults();
  }, [filterParams, scrollToResults]);

  // Funding toggle: same 36px height as the view buttons; counts reflect the other active filters.
  // On phones it sits in the sticky bar, so it hides and returns together with the search box.
  const fundingToggle = (
            <div role="radiogroup" aria-label="Funding" className="flex flex-1 sm:flex-none h-9 p-0.5 rounded-[10px] sm:rounded-lg bg-gray-200/60 sm:bg-gray-100 dark:bg-gray-800/80 sm:border border-gray-200 dark:border-gray-700">
              {FUNDING_OPTIONS.map(opt => {
                const active = shownFunding === opt.value;
                return (
                  <button
                    key={opt.value || 'all'}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleFundingChange(opt.value)}
                    className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap px-1 sm:px-3 h-full rounded-lg sm:rounded-md text-[13px] sm:text-xs font-semibold sm:font-bold font-jakarta transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                      active
                        ? 'bg-white dark:bg-gray-900 text-navy dark:text-white shadow-sm'
                        : 'text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
                    }`}
                  >
                    {opt.value === 'funded' && <TrendingUp className={`hidden sm:block w-3.5 h-3.5 ${active ? 'text-brand' : ''}`} />}
                    <span>{opt.label}</span>
                    <span className={`tabular-nums text-[11px] font-medium sm:font-semibold sm:px-1.5 rounded ${
                      active ? 'sm:bg-brand/10 text-brand' : 'sm:bg-gray-200/70 sm:dark:bg-gray-700/70 text-gray-500 dark:text-gray-400'
                    }`}>
                      {counts[opt.key]}
                    </span>
                  </button>
                );
              })}
            </div>
  );

  const resultsRow = (
        <div className="flex flex-col gap-2 min-w-0">
          {/* Active Filter Tags */}
          {activeFiltersCount > 0 && (
            <div className="flex sm:flex-wrap items-center gap-1.5 sm:gap-2 pt-1 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto sm:overflow-visible scrollbar-hide [&>*]:shrink-0">
              <span className="hidden sm:inline text-xs font-bold text-gray-400 uppercase tracking-wide mr-1 font-jakarta select-none">Active Filters:</span>
              {stage && (
                <button onClick={() => removeFilter('stage')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('stage', stage)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {category && (
                <button onClick={() => removeFilter('category')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('category', category)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {sub && (
                <button onClick={() => removeFilter('sub')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('sub', sub)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {role && (
                <button onClick={() => removeFilter('role')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('role', role)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {businessType && (
                <button onClick={() => removeFilter('businessType')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('businessType', businessType)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {status && (
                <button onClick={() => removeFilter('status')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('status', status)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {employeeRange && (
                <button onClick={() => removeFilter('employeeRange')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('employeeRange', employeeRange)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {country && (
                <button onClick={() => removeFilter('country')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('country', country)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {city && (
                <button onClick={() => removeFilter('city')} className="flex items-center gap-1.5 px-3 min-h-[32px] sm:min-h-0 py-1 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold bg-brand/5 border border-brand/20 text-brand hover:bg-brand/10 transition-colors font-jakarta">
                  <span>{getFilterLabel('city', city)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              <button onClick={clearSearch} className="text-xs text-brand hover:underline font-jakarta font-bold px-2 py-1">
                Clear all
              </button>
            </div>
          )}

          {/* Results Count & View Toggle */}
          <div className="flex items-center justify-between gap-x-3 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">
            <p aria-live="polite" className="min-w-0">
              {loading ? (
                <span className="flex items-center gap-1.5"><Loader2 className="w-4 h-4 animate-spin" /> Finding startups...</span>
              ) : (
                <>Found <span className="font-semibold sm:font-bold text-navy dark:text-white">{total}</span> {total === 1 ? 'startup' : 'startups'}</>
              )}
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden sm:block">{fundingToggle}</div>
            <div role="group" aria-label="View" className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                className={`btn-icon w-8 h-8 sm:w-9 sm:h-9 ${viewMode === 'grid' ? 'btn-icon-active' : ''}`}
                aria-label="Grid view"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={`btn-icon w-8 h-8 sm:w-9 sm:h-9 ${viewMode === 'list' ? 'btn-icon-active' : ''}`}
                aria-label="List view"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
            </div>
          </div>
        </div>
  );

  const setFilter = (setter: (v: string) => void) => (value: string) => {
    hasUserInteracted.current = true;
    setter(value);
    setCurrentPage(1);
  };

  const noAll = (opts: { value: string; label: string }[]) => opts.filter((o) => o.value !== '');
  const sidebarGroups: SidebarGroup[] = [
    { key: 'category', label: 'Sector', value: category, initial: 8 },
    { key: 'sub', label: 'Sub-sector', value: sub, labelFor: subLabel, initial: 8 },
    { key: 'role', label: 'What they build', value: role, options: AI_ROLES.map((r) => ({ value: r.slug, label: r.name })), initial: 8 },
    { key: 'stage', label: 'Funding stage', value: stage, options: noAll(STAGES), initial: 7 },
    { key: 'city', label: 'City', value: city, initial: 6 },
    { key: 'employeeRange', label: 'Team size', value: employeeRange, options: noAll(EMPLOYEE_RANGES).map((o) => ({ ...o, label: o.label.replace(' employees', '').replace(' - ', ' to ') })) },
    { key: 'country', label: 'Headquarters', value: country, options: noAll(COUNTRIES) },
    { key: 'businessType', label: 'Business model', value: businessType, options: noAll(BUSINESS_TYPES), folded: true },
    { key: 'status', label: 'Company status', value: status, options: noAll(STATUSES), folded: true },
  ];
  const sidebarSetters: Record<FacetKey, (v: string) => void> = {
    category: setCategory, sub: setSub, role: setRole, stage: setStage, city: setCity, employeeRange: setEmployeeRange,
    country: setCountry, businessType: setBusinessType, status: setStatus,
  };
  const onSidebarChange = (key: FacetKey, value: string) => setFilter(sidebarSetters[key])(value);

  return (
    <div className="space-y-3 sm:space-y-5 touch-manipulation">
      {/* ── Search & filter bar: sticks under the site header, hides while scrolling down, returns on scroll up ── */}
      <div ref={barAnchorRef} aria-hidden className="h-0 !mt-0" />
      <div
        ref={barRef}
        style={{
          top: bar.headerOffset,
          transform: bar.hidden ? `translate3d(0, calc(-100% - ${bar.headerOffset}px), 0)` : 'translate3d(0, 0, 0)',
          transition: 'transform 360ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        className={`sticky z-30 !mt-0 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2 sm:py-3 flex flex-col gap-2 sm:gap-3 will-change-transform motion-reduce:!transition-none ${folded ? 'pointer-events-none' : ''}`}
      >
      {/* Full-bleed backdrop: runs edge to edge of the window while the controls stay aligned with the content */}
      {/* Once the bar is stuck, the backdrop also reaches up behind the site header. The header is a floating pill
          with see-through space around it, so without this the cards showed in a band above the search bar. */}
      <div
        aria-hidden
        style={{ top: bar.stuck ? -bar.headerOffset : 0, clipPath: `inset(0 0 ${folded ? fold!.clip : 0}px 0)`, transition: `clip-path ${FOLD}` }}
        className={`absolute bottom-0 -left-[100vw] -right-[100vw] -z-10 bg-page dark:bg-page-dark sm:bg-page/95 sm:dark:bg-page-dark/95 sm:backdrop-blur-md transition-shadow duration-300 ${
          bar.stuck ? 'shadow-[0_8px_16px_-12px_rgba(0,0,0,0.25)] border-b border-gray-200/70 dark:border-gray-800' : ''
        }`}
      />
      {/* ── Category Pills ── */}
      <div ref={pillsRef} className="order-2 sm:order-1 min-w-0 lg:hidden transition-opacity duration-200 motion-reduce:transition-none" style={folded ? { opacity: 0 } : undefined} inert={folded ? true : undefined}>
        <div className="relative">
          <div
            ref={categoryScrollerRef}
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 py-1 -my-1 sm:m-0 sm:px-0 sm:pt-0 sm:pb-1 cursor-grab active:cursor-grabbing select-none"
            onScroll={updateSectorOverflow}
            onMouseDown={(e) => {
              isDragging.current = true;
              wasDragged.current = false;
              dragStartX.current = e.pageX;
              scrollStartX.current = categoryScrollerRef.current?.scrollLeft ?? 0;
            }}
            onMouseMove={(e) => {
              if (!isDragging.current || !categoryScrollerRef.current) return;
              e.preventDefault();
              const dx = e.pageX - dragStartX.current;
              if (Math.abs(dx) > 3) wasDragged.current = true;
              categoryScrollerRef.current.scrollLeft = scrollStartX.current - dx;
            }}
            onMouseUp={() => { isDragging.current = false; }}
            onMouseLeave={() => { isDragging.current = false; }}
            onClickCapture={(e) => {
              if (wasDragged.current) { e.stopPropagation(); e.preventDefault(); }
            }}
          >
            <button
              onClick={() => handleCategoryChange('')}
              className={`relative shrink-0 h-8 sm:h-auto px-3 sm:px-4 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-bold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
                category === ''
                  ? 'bg-brand text-white sm:shadow-sm'
                  : 'bg-gray-200/60 sm:bg-gray-100 dark:bg-gray-800 text-gray-700 sm:text-gray-600 dark:text-gray-300 sm:dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              All Sectors
            </button>
            {sectors.map(name => ({ value: name, label: sectorShortLabel(name) })).map(cat => (
              <button
                key={cat.value}
                onClick={() => handleCategoryChange(cat.value)}
                className={`relative shrink-0 h-8 sm:h-auto px-3 sm:px-4 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-bold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
                  category === cat.value
                    ? 'bg-brand text-white sm:shadow-sm'
                    : 'bg-gray-200/60 sm:bg-gray-100 dark:bg-gray-800 text-gray-700 sm:text-gray-600 dark:text-gray-300 sm:dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          {sectorOverflow.left && (
            <div className="absolute -left-4 sm:left-0 top-0 bottom-0 sm:bottom-1 w-10 sm:w-auto flex items-center sm:pr-8 bg-gradient-to-r from-gray-50 via-gray-50/90 dark:from-gray-950 dark:via-gray-950/90 to-transparent pointer-events-none">
              <button type="button" onClick={() => scrollSectors(-1)} className="btn-icon w-7 h-7 pointer-events-auto hidden sm:inline-flex" aria-label="Scroll sectors left">
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          )}
          {sectorOverflow.right && (
            <div className="absolute -right-4 sm:right-0 top-0 bottom-0 sm:bottom-1 w-10 sm:w-auto flex items-center justify-end sm:pl-8 bg-gradient-to-l from-gray-50 via-gray-50/90 dark:from-gray-950 dark:via-gray-950/90 to-transparent pointer-events-none">
              <button type="button" onClick={() => scrollSectors(1)} className="btn-icon w-7 h-7 pointer-events-auto hidden sm:inline-flex" aria-label="Scroll sectors right">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Phones: funding stays with the search box, in the bar rather than the scrolling pills */}
      <div className="sm:hidden order-3">{fundingToggle}</div>

      {/* ── Search + Toggle Row ── */}
      <div className="order-1 sm:order-2 space-y-3">
        {/* Main Search Row */}
        <div
          ref={searchRowRef}
          className="flex items-start sm:items-center gap-2 sm:gap-3 sm:rounded-lg sm:border sm:border-gray-200 dark:sm:border-gray-700 sm:bg-white dark:sm:bg-gray-900 sm:p-2 pointer-events-auto motion-reduce:!transition-none"
          style={isDesktop ? { transform: folded ? `translate3d(0, ${-fold!.lift}px, 0)` : 'translate3d(0, 0, 0)', transition: `transform ${FOLD}` } : undefined}
        >
          <div className="flex-1 min-w-0">
            <SmartSearchBox
              value={query}
              onChange={(v) => {
                hasUserInteracted.current = true;
                setQuery(v);
                if (!v.trim() && funding === 'all') setFunding(''); // "All" only existed to override the text
              }}
              noun="startups"
              examples={STARTUP_EXAMPLES}
              loading={loading && !!query.trim()}
              suggestions={suggestions}
              resultCount={query.trim() && !loading ? total : null}
              chips={understood?.chips}
              relaxed={understood?.relaxed}
              onRemoveChip={(chip) => { hasUserInteracted.current = true; setQuery(q => removeChipFromQuery(q, chip)); }}
              onOpenChange={setSearchOpen}
              look="filled"
            />
          </div>

          <div className="flex gap-2 sm:gap-3 shrink-0">
          <button
            onClick={() => {
              if (window.matchMedia('(min-width: 640px)').matches) setShowAdvanced(!showAdvanced);
              else setSheetOpen(true);
            }}
            aria-label={activeFiltersCount > 0 ? `Filters, ${activeFiltersCount} on` : 'Filters'}
            aria-haspopup="dialog"
            className={`relative lg:hidden flex items-center justify-center gap-2 w-10 h-10 sm:w-auto sm:px-4 sm:py-2.5 rounded-md border font-jakarta text-sm font-semibold transition-colors duration-200 select-none sm:h-11 active:scale-95 motion-reduce:active:scale-100 ${
              showAdvanced || activeFiltersCount > 0 || !!sort
                ? 'border-brand bg-brand/5 text-brand shadow-sm'
                : 'border-gray-200 dark:border-gray-700 sm:border-transparent bg-white sm:bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-50 sm:hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span className="hidden sm:inline">Filters</span>
            {activeFiltersCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 sm:static w-5 h-5 flex items-center justify-center bg-brand text-white text-xs font-bold rounded-full animate-scale-in">
                {activeFiltersCount}
              </span>
            )}
            <span className="hidden sm:inline">{showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}</span>
          </button>

          {/* Sort Dropdown (on phones, sort lives in the filters sheet) */}
          <div className="relative hidden sm:block">
            <select
              value={sort}
              onChange={e => { hasUserInteracted.current = true; setSort(e.target.value); setCurrentPage(1); }}
              className={`appearance-none flex items-center gap-2 pl-9 pr-8 py-2 sm:py-2.5 rounded-md border font-jakarta text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer min-h-[44px] sm:min-h-0 sm:h-11 ${
                sort
                  ? 'border-brand bg-brand/5 text-brand shadow-sm'
                  : 'border-transparent bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
              }`}
            >
              {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            <ArrowUpDown className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
            <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
          </div>
          {/* Same as "Search jobs" on AI Jobs. Results already follow the text as it's typed, so this closes the
              suggestions and brings the results into view. */}
          <button type="button"
            onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); scrollToResults(); }}
            className="hidden sm:inline-flex items-center h-11 px-6 rounded-md bg-brand text-white font-sora font-bold text-sm hover:bg-brand/90 transition-colors shrink-0">
            Search startups
          </button>
          </div>
        </div>

        {/* Collapsible Advanced Filters Grid */}
        {showAdvanced && (
          <div className="lg:hidden bg-gray-50/50 dark:bg-gray-900/30 border border-gray-200/60 dark:border-gray-800 rounded-lg p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 animate-scale-in max-h-[45vh] overflow-y-auto overscroll-contain">
            {/* Stage Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Funding Stage</label>
              <select
                value={stage}
                onChange={e => { hasUserInteracted.current = true; setStage(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                {STAGES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>


            {/* Sub-sector (once a sector is chosen) and what they build */}
            {category && subOptions.length > 0 && (
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Sub-sector</label>
              <select
                value={sub}
                onChange={e => { hasUserInteracted.current = true; setSub(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                <option value="">All sub-sectors</option>
                {subOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </div>
            )}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">What They Build</label>
              <select
                value={role}
                onChange={e => { hasUserInteracted.current = true; setRole(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                <option value="">Anything</option>
                {AI_ROLES.map(r => <option key={r.slug} value={r.slug}>{r.name}</option>)}
              </select>
            </div>

            {/* Business Model Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Business Model</label>
              <select
                value={businessType}
                onChange={e => { hasUserInteracted.current = true; setBusinessType(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                {BUSINESS_TYPES.map(bt => <option key={bt.value} value={bt.value}>{bt.label}</option>)}
              </select>
            </div>

            {/* Company Status Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Company Status</label>
              <select
                value={status}
                onChange={e => { hasUserInteracted.current = true; setStatus(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                {STATUSES.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
              </select>
            </div>

            {/* Employee Size Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Team Size</label>
              <select
                value={employeeRange}
                onChange={e => { hasUserInteracted.current = true; setEmployeeRange(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                {EMPLOYEE_RANGES.map(er => <option key={er.value} value={er.value}>{er.label}</option>)}
              </select>
            </div>

            {/* Country Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Country</label>
              <select
                value={country}
                onChange={e => { hasUserInteracted.current = true; setCountry(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                {COUNTRIES.map(co => <option key={co.value} value={co.value}>{co.label}</option>)}
              </select>
            </div>

            {/* City Filter */}
            <div className="flex flex-col">
              <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide mb-1 font-jakarta">Headquarters City</label>
              <select
                value={city}
                onChange={e => { hasUserInteracted.current = true; setCity(e.target.value); setCurrentPage(1); }}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
              >
                <option value="">All Cities</option>
                {cities.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            {/* Clear All Button Grid Cell */}
            <div className="flex items-end">
              <button
                onClick={clearSearch}
                className="w-full px-3 py-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 text-gray-500 hover:text-brand hover:border-brand/40 text-xs font-semibold font-jakarta transition-colors min-h-[36px]"
              >
                Reset All Filters
              </button>
            </div>
          </div>
        )}

        {/* On phones this row scrolls away with the page, so the sticky bar stays small. */}
        <div className="hidden sm:block transition-opacity duration-200 motion-reduce:transition-none" style={folded ? { opacity: 0 } : undefined} inert={folded ? true : undefined}>{resultsRow}</div>
      </div>
      </div>

      <div className="sm:hidden !mt-2.5 !mb-[-0.5rem]">{resultsRow}</div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filters"
        flush
        headerAction={(activeFiltersCount > 0 || sort) ? (
          <button type="button" onClick={clearSearch} className="min-h-[44px] px-2 text-sm font-semibold text-brand font-jakarta">Clear all</button>
        ) : null}
        footer={(
          <button type="button" onClick={() => setSheetOpen(false)} className="w-full min-h-[48px] rounded-xl bg-brand text-white font-jakarta font-bold text-[15px] inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform duration-150 motion-reduce:transition-none">
            {loading ? <><Loader2 className="w-4 h-4 animate-spin" aria-hidden /> Finding startups</> : `Show ${total} ${total === 1 ? 'startup' : 'startups'}`}
          </button>
        )}
      >
        <FilterList sheetOpen={sheetOpen} rows={[
          { key: 'sort', label: 'Sort by', options: SORT_OPTIONS, value: sort, onChange: setFilter(setSort), emptyLabel: 'Default' },
          { key: 'category', label: 'Sector', options: [{ value: '', label: 'All sectors' }, ...sectors.map(c => ({ value: c, label: c }))], value: category, onChange: setFilter(setCategory) },
          ...(category && (subOptions.length > 0 || sub) ? [{ key: 'sub', label: 'Sub-sector', options: [{ value: '', label: 'All sub-sectors' }, ...subOptions], value: sub, onChange: setFilter(setSub) }] : []),
          { key: 'role', label: 'What they build', options: [{ value: '', label: 'Anything' }, ...AI_ROLES.map(r => ({ value: r.slug as string, label: r.name as string }))], value: role, onChange: setFilter(setRole) },
          { key: 'stage', label: 'Funding stage', options: STAGES, value: stage, onChange: setFilter(setStage) },
          { key: 'businessType', label: 'Business model', options: BUSINESS_TYPES, value: businessType, onChange: setFilter(setBusinessType) },
          { key: 'employeeRange', label: 'Team size', options: EMPLOYEE_RANGES.map(e => ({ ...e, label: e.label.replace(' employees', '') })), value: employeeRange, onChange: setFilter(setEmployeeRange) },
          { key: 'status', label: 'Company status', options: STATUSES, value: status, onChange: setFilter(setStatus) },
          { key: 'country', label: 'Country', options: COUNTRIES, value: country, onChange: setFilter(setCountry) },
          { key: 'city', label: 'City', options: [{ value: '', label: 'All Cities' }, ...cities.map(c => ({ value: c, label: c }))], value: city, onChange: setFilter(setCity) },
        ]} />
      </BottomSheet>

      <h2 className="sr-only">Startup results</h2>
      {/* Desktop: filters in a column beside the results. Phones and tablets keep the Filters button and sheet.
          lg:!mt-1: the sticky bar already ends in padding, so only a small step down to the filters and cards. */}
      <div className="lg:grid lg:grid-cols-[232px_minmax(0,1fr)] lg:gap-8 lg:!mt-1">
      {isDesktop && (
        <StartupFilterSidebar
          groups={sidebarGroups}
          facets={facets}
          onChange={onSidebarChange}
          onClearAll={clearSearch}
          activeCount={activeFiltersCount}
          top={bar.headerOffset + barHeight + 12}
        />
      )}
      <div className="min-w-0 space-y-3 sm:space-y-5">
      {/* ── Grid ── */}
      {loading && startups.length === 0 ? (
        /* Skeleton loading — matches card layout exactly */
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-3">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <div key={i} className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-4 sm:p-5 animate-pulse">
              {/* Header: logo + name */}
              <div className="flex items-start gap-2.5 sm:gap-3 mb-3 sm:mb-4">
                <div className="w-11 h-11 sm:w-14 sm:h-14 rounded-md bg-gray-100 dark:bg-gray-800 shrink-0" />
                <div className="flex-1 min-w-0 pt-1">
                  <div className="h-4 sm:h-5 w-3/4 bg-gray-100 dark:bg-gray-800 rounded mb-2" />
                  <div className="h-3 w-1/2 bg-gray-100 dark:bg-gray-800 rounded" />
                </div>
              </div>
              {/* Tagline */}
              <div className="h-3 w-full bg-gray-100 dark:bg-gray-800 rounded mb-2" />
              <div className="h-3 w-4/5 bg-gray-100 dark:bg-gray-800 rounded mb-4" />
              {/* Tags */}
              <div className="flex gap-2 mb-3">
                <div className="h-6 w-16 bg-gray-100 dark:bg-gray-800 rounded-full" />
                <div className="h-6 w-12 bg-gray-100 dark:bg-gray-800 rounded-full" />
                <div className="h-6 w-14 bg-gray-100 dark:bg-gray-800 rounded-full" />
              </div>
              {/* Footer */}
              <div className="pt-3 border-t border-gray-100 dark:border-gray-800 flex justify-between">
                <div className="h-3 w-20 bg-gray-100 dark:bg-gray-800 rounded" />
                <div className="h-3 w-16 bg-gray-100 dark:bg-gray-800 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : startups.length === 0 && !loading ? (
        <div className="text-center py-12 sm:py-16">
          <Building2 className="w-12 h-12 text-gray-200 dark:text-gray-700 mx-auto mb-3" />
          <p className="text-gray-900 dark:text-white font-sora font-bold text-base mb-1">No startups found</p>
          <p className="text-gray-400 font-jakarta text-sm mb-5 max-w-md mx-auto">
            {query
              ? `No results for "${query}"${activeFiltersCount > 0 ? ' with the active filters' : ''}. Try a different search term or adjust your filters.`
              : 'No startups match your current filters. Try broadening your search.'}
          </p>
          <button onClick={clearSearch} className="inline-flex items-center gap-1.5 text-sm text-brand font-semibold hover:underline font-jakarta mb-4">
            <X className="w-3.5 h-3.5" /> Clear all filters
          </button>
          {/* They looked for a startup and it isn't here: the best moment to offer adding it. */}
          <p className="text-sm text-gray-600 dark:text-gray-400 font-jakarta mb-6">
            Can’t find your startup? <a href="/submit-startup" className="font-semibold text-gray-900 dark:text-white underline underline-offset-2">Add your startup</a>. It’s free.
          </p>

          {/* Suggested categories */}
          <div className="border-t border-gray-100 dark:border-gray-800 pt-5 mt-2">
            <p className="text-xs text-gray-400 font-jakarta font-semibold uppercase tracking-wide mb-3 flex items-center justify-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Popular categories
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {sectors.slice(0, 6).map(cat => (
                <button
                  key={cat}
                  onClick={() => { hasUserInteracted.current = true; setQuery(''); setCategory(cat); setShowAdvanced(false); setCurrentPage(1); }}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold font-jakarta bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-brand/10 hover:text-brand transition-colors"
                >
                  {sectorShortLabel(cat)}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className={`${viewMode === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-3' : 'flex flex-col gap-1.5 sm:gap-2'} transition-opacity duration-150 ${loading ? 'opacity-40 pointer-events-none' : 'opacity-100'}`}>
          {startups.map(s => viewMode === 'list' ? (
            /* ── List View Card ── */
            <IntentLink key={s.slug} href={`/startups/${s.slug}`} className="group">
              <div className="relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg px-3.5 sm:px-4 py-3 active:bg-gray-50 dark:active:bg-gray-800/60 sm:active:bg-white sm:dark:active:bg-gray-900 hover:shadow-md hover:border-brand/30 dark:hover:border-brand/30 transition-all duration-200 flex items-center gap-3">
                {/* Logo */}
                <div className="relative shrink-0">
                  <div className="w-10 h-10 rounded-lg bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700 overflow-hidden">
                    {s.logoUrl ? (
                      <Image src={s.logoUrl} alt={s.name} className="w-full h-full object-cover" width={40} height={40} sizes="40px" />
                    ) : (
                      <div className="flex items-center justify-center w-full h-full"><Building2 className="w-5 h-5 text-brand" /></div>
                    )}
                  </div>
                </div>

                {/* Name & Tagline — takes remaining space */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h3 className="font-sora font-semibold sm:font-bold text-[15px] sm:text-sm text-navy dark:text-white group-hover:text-brand transition-colors truncate">{s.name}</h3>
                    {s.isVerified && <VerifiedBadge size="sm" />}
                    {isNewStartup(s.foundedYear) && (
                      <span className="shrink-0 rounded-full bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:text-emerald-400 font-jakarta">New</span>
                    )}
                    {s.isFeatured && (
                      <span className="shrink-0 rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-brand font-jakarta">Featured</span>
                    )}
                  </div>
                  <p className="text-gray-500 dark:text-gray-400 text-[13px] sm:text-xs font-jakarta line-clamp-1 mt-0.5">{s.tagline}</p>
                </div>

                {/* Right-side columns — pushed to the end */}
                <div className="hidden sm:flex items-center gap-2 shrink-0 ml-auto">
                  {/* Category */}
                  <div className="w-[120px] flex justify-start">
                    {s.category ? (
                      <span className="text-[10px] font-semibold bg-brand/10 dark:bg-brand/20 text-brand px-1.5 py-0.5 rounded-full truncate max-w-full">{category === s.category && s.subSector ? s.subSector : sectorShortLabel(s.category)}</span>
                    ) : <span className="text-[10px] text-gray-300">—</span>}
                  </div>

                  {/* Stage */}
                  <div className="w-[80px] flex justify-start">
                    <span className="text-[10px] font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-1.5 py-0.5 rounded-full">{stageLabel(s.stage)}</span>
                  </div>

                  {/* Location */}
                  <div className="hidden md:flex w-[100px] justify-start text-xs font-jakarta">
                    {s.headquartersCity ? (
                      <span className="flex items-center gap-0.5 text-gray-400 truncate"><MapPin className="w-3 h-3 shrink-0" />{s.headquartersCity}</span>
                    ) : <span className="text-gray-300">—</span>}
                  </div>

                  {/* Funding */}
                  <div className="hidden md:flex w-[65px] justify-end">
                    <span className={`font-sora font-bold text-xs ${formatUsd(Number(s.totalUsd)) ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'}`}>
                      {formatUsd(Number(s.totalUsd)) || '—'}
                    </span>
                  </div>
                </div>

                {/* Arrow */}
                <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <svg className="w-4 h-4 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </div>
              </div>
            </IntentLink>
          ) : (
            /* ── Grid View Card ── */
            <IntentLink key={s.slug} href={`/startups/${s.slug}`} className="group">
              <div className="relative bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg p-3.5 sm:p-5 active:bg-gray-50 dark:active:bg-gray-800/60 sm:active:bg-white sm:dark:active:bg-gray-900 hover:shadow-xl hover:border-brand/30 dark:hover:border-brand/30 transition-all duration-300 h-full flex flex-col">
                {/* Featured ribbon */}
                {s.isFeatured && (
                  <span className="absolute top-2.5 right-2.5 sm:top-3 sm:right-3 rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-brand font-jakarta">
                    Featured
                  </span>
                )}

                {/* Header Section */}
                <div className="flex items-center sm:items-start gap-2.5 sm:gap-3 mb-2 sm:mb-3">
                  <div className="relative shrink-0">
                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-md bg-white dark:bg-gray-800 border sm:border-2 border-gray-100 dark:border-gray-700 sm:shadow-sm overflow-hidden">
                      {s.logoUrl ? (
                        <Image src={s.logoUrl} alt={s.name} className="w-full h-full object-cover" width={48} height={48} sizes="48px" />
                      ) : (
                        <div className="flex items-center justify-center w-full h-full"><Building2 className="w-5 h-5 sm:w-6 sm:h-6 text-brand" /></div>
                      )}
                    </div>
                  </div>

                  <div className={`flex-1 min-w-0 ${s.isFeatured ? 'pr-14' : ''}`}>
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <h3 className="font-sora font-semibold sm:font-extrabold text-[15px] sm:text-base text-navy dark:text-white group-hover:text-brand transition-colors truncate">{s.name}</h3>
                      {s.isVerified && <VerifiedBadge size="sm" />}
                      {isNewStartup(s.foundedYear) && (
                        <span className="shrink-0 rounded-full bg-emerald-50 dark:bg-emerald-900/30 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-emerald-700 dark:text-emerald-400 font-jakarta">New</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs sm:text-[11px] text-gray-500 dark:text-gray-400 font-jakarta">
                      {s.headquartersCity && (
                        <span className="flex items-center gap-0.5"><MapPin className="w-2.5 h-2.5" />{s.headquartersCity}</span>
                      )}
                      {s.headquartersCity && s.foundedYear && <span className="text-gray-300 dark:text-gray-600">·</span>}
                      {s.foundedYear && <span>Est. {s.foundedYear}</span>}
                    </div>
                  </div>
                </div>

                <p className="text-gray-600 dark:text-gray-300 text-[13px] sm:text-xs font-jakarta leading-snug sm:leading-relaxed mb-2.5 sm:mb-3 line-clamp-2 flex-1">{s.tagline}</p>

                <div className="flex items-center gap-1.5 mb-2.5 sm:mb-3">
                  {s.category && (
                    <span className="text-xs sm:text-[11px] font-medium sm:font-semibold bg-brand/10 dark:bg-brand/20 text-brand px-2 py-0.5 rounded-full truncate max-w-[120px]">{category === s.category && s.subSector ? s.subSector : sectorShortLabel(s.category)}</span>
                  )}
                  <span className="text-xs sm:text-[11px] font-medium sm:font-semibold bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 px-2 py-0.5 rounded-full">{stageLabel(s.stage)}</span>
                  {s.status && s.status !== 'ACTIVE' && (
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${s.status === 'ACQUIRED' ? 'bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400' : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400'}`}>
                      {s.status === 'PUBLIC' ? 'IPO' : s.status}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-gray-100 dark:border-gray-800 text-xs font-jakarta">
                  <div className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Team</span>
                    <span className="font-semibold text-navy dark:text-gray-200">{s.employeeCount ? `${s.employeeCount}+` : '1-10'}</span>
                  </div>
                  <div className="flex items-center gap-1 text-gray-500 dark:text-gray-400">
                    <span>Raised</span>
                    <span className={`font-sora font-bold ${formatUsd(Number(s.totalUsd)) ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 dark:text-gray-500'}`}>
                      {formatUsd(Number(s.totalUsd)) || '—'}
                    </span>
                  </div>
                </div>

                <div className="absolute top-5 right-5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <div className="w-6 h-6 rounded-full bg-brand/10 dark:bg-brand/20 flex items-center justify-center">
                    <svg className="w-3 h-3 text-brand" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              </div>
            </IntentLink>
          ))}
        </div>
      )}

      {/* ── Infinite Scroll Sentinel ── */}
      {hasMore && !loading && !loadingMore && (
        <InfiniteScrollTrigger onIntersect={loadMore} />
      )}
      {loadingMore && (
        <div className="flex items-center justify-center py-6">
          <Loader2 className="w-5 h-5 text-brand animate-spin" />
        </div>
      )}
      </div>
      </div>
    </div>
  );
}

function InfiniteScrollTrigger({ onIntersect }: { onIntersect: () => void }) {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const onIntersectRef = useRef(onIntersect);
  onIntersectRef.current = onIntersect;

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          onIntersectRef.current();
        }
      },
      { rootMargin: '200px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={sentinelRef} className="flex items-center justify-center py-6">
      <Loader2 className="w-5 h-5 text-brand animate-spin" />
    </div>
  );
}
