'use client';

import { ToolMark } from '@/components/ui/DefaultMarks';
import React, { useState, useMemo, useRef, useEffect, useDeferredValue, useCallback } from 'react';
import IntentLink from '@/components/IntentLink';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import { useListRestore } from '@/hooks/useListRestore';
import { Star, Zap, ArrowRight, Check, Plus, X, BarChart, Search, Grid3X3, List, Loader2, SlidersHorizontal, ChevronDown, ChevronLeft, ChevronRight, SearchX } from 'lucide-react';
import BookmarkButton from './BookmarkButton';
import { TOOLS_CATEGORY_EVENT } from './tools/CategoryTileLink';
import UpvoteButton from './tools/UpvoteButton';
import { useHeadroomBar } from '@/hooks/useHeadroomBar';
import BottomSheet from './ui/BottomSheet';
import FilterList, { type FilterRow } from './ui/FilterList';
import SmartSearchBox, { type SearchSuggestion } from './search/SmartSearchBox';
import { indexTools, searchTools } from '@/lib/search/tool-search';
import { filterAndSortTools, tagGroupIndex } from '@/lib/tools/filter';
import { removeChipFromQuery } from '@/lib/search/understand';
import type { ToolFacets } from '@/lib/tools/facets';
import { compareHref } from '@/lib/tools/compare-slug';
import { decodeDirectory } from '@/lib/tools/directory-wire';
import { PriceChip } from './tools/ToolMiniCard';

const TOOL_EXAMPLES = [
  'Free AI tool to write blog posts',
  'Generate images from text',
  'Code assistant with API',
  'Summarize long PDFs',
  'Open source chatbot',
  'Turn meetings into notes',
];

interface ToolPick {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  categorySlug: string;
  parentCategory?: string | null;
  parentCategorySlug?: string | null;
  rating: number;
  pricing: string;
  verdict: string;
  logoUrl?: string;
  hasApi?: boolean;
  hasMobileApp?: boolean;
  freeTrialDays?: number | null;
  upvoteCount?: number;
  launchYear?: number;
  country?: string;
  founderNames?: string[];
}

interface TagItem {
  id: string;
  name: string;
  slug: string;
  emoji: string | null;
  groupId: string;
  sortOrder: number;
  tagCount: number;
}

interface TagGroupItem {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  description: string | null;
  sortOrder: number;
  displayMode: string;
  maxVisibleDefault: number;
  tags: TagItem[];
}

interface ToolsListProps {
  picks: ToolPick[];
  tagGroups?: TagGroupItem[];
  toolTagMap?: Record<string, string[]>;
  initialTagId?: string | null;
  initialPricing?: string | null;
  /** Set on a category page: `picks` are already that category's tools, so the parent-category pills are hidden
   *  and filtering starts (and resets) inside this parent category. */
  scopeCategory?: string | null;
  /** Subcategory selected on first render (a subcategory page shows its parent's tools, filtered to it). */
  initialSubcategory?: string | null;
  /** Called whenever the selected subcategory changes ('all' for none). */
  onSubcategoryChange?: (slug: string) => void;
  /**
   * Set on /tools: `picks` is only the first, top-rated part of the directory and `fullDataUrl` returns all of it
   * (`{ tools, toolTagMap }`). It is loaded the first time the visitor interacts with the list; until then the
   * filter options and counts come from `facets` (computed from the full directory on the server).
   */
  fullDataUrl?: string;
  /**
   * Set on the full tools list: search, filters, sorting and other pages are worked out on the server
   * (/api/tools/search, lib/tools/server-search.ts) and only that page's tools are sent. The browser never holds
   * the whole directory, so the list stays quick however many tools there are. `picks` are the tools of
   * `paginate.initialPage` in the default order, and filter options and counts come from `facets`.
   */
  searchUrl?: string;
  facets?: ToolFacets;
  /**
   * Numbered pages in place of endless scrolling. With `fullDataUrl`, `picks` are exactly the tools of page
   * `initialPage` in the default order (top rated, no filters), so that page is in the HTML the server sends;
   * the rest of the directory loads when the visitor filters, sorts or changes page.
   */
  paginate?: { pageSize: number; initialPage: number };
  /** On wide screens, show the filters in a column beside the results in place of the pills and the Filters button. */
  sidebar?: boolean;
}

type SortOption = 'relevance' | 'rating' | 'upvotes' | 'name' | 'newest';
const SORT_OPTIONS: SortOption[] = ['relevance', 'rating', 'upvotes', 'name', 'newest'];
type ViewMode = 'grid' | 'list';

const ITEMS_PER_PAGE = 30;
/** Categories shown in the filter sidebar before "Show all" (the list is sorted biggest first). */
const SIDEBAR_CATEGORIES = 6;

// Primary filter groups shown expanded by default (sortOrder 1-4)
const PRIMARY_GROUP_SLUGS = ['pricing-access', 'platform-access', 'target-user', 'ai-model-technology'];

export default function ToolsListWithComparison({ picks: firstPicks, tagGroups: firstTagGroups = [], toolTagMap: firstTagMap = {}, initialTagId, initialPricing, scopeCategory, initialSubcategory, onSubcategoryChange, fullDataUrl, searchUrl, facets, paginate, sidebar }: ToolsListProps) {
  const defaultCategory = scopeCategory || 'all';
  const router = useRouter();
  const pathname = usePathname();
  const [page, setPage] = useState(paginate?.initialPage ?? 1);
  const pageSize = paginate?.pageSize ?? ITEMS_PER_PAGE;
  const listTopRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState<{ tools: ToolPick[]; toolTagMap: Record<string, string[]>; tagGroups: TagGroupItem[] } | null>(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const fullRequested = useRef(false);
  /** A ?tag=<slug> link waiting for the full tag list. */
  const pendingTagSlug = useRef<string | null>(null);
  /** The server works out search, filters and pages (see `searchUrl`); this component never loads every tool. */
  const serverMode = !!searchUrl;
  /** The page the server sent for the current search and filters; `key` says which search it answers. */
  const [remote, setRemote] = useState<{ key: string; tools: ToolPick[]; total: number; toolTagMap: Record<string, string[]>; relaxed: boolean } | null>(null);
  /** Every filter tag, fetched for the full filters panel in server mode. */
  const [allTagGroups, setAllTagGroups] = useState<TagGroupItem[] | null>(null);
  const picks = full?.tools ?? firstPicks;
  const toolTagMap = useMemo(
    () => (serverMode && remote ? { ...firstTagMap, ...remote.toolTagMap } : full?.toolTagMap ?? firstTagMap),
    [serverMode, remote, full, firstTagMap],
  );
  const tagGroups = full?.tagGroups ?? allTagGroups ?? firstTagGroups;
  /** Only the first tools are loaded so far (see `fullDataUrl`); always so in server mode. */
  const partial = serverMode || (!!fullDataUrl && !full);
  const ensureFull = useCallback(() => {
    if (searchUrl) {
      // Server mode: the tools stay on the server. Only the complete list of filter tags is fetched, once.
      if (fullRequested.current) return;
      fullRequested.current = true;
      setLoadingFull(true);
      fetch(`${searchUrl}?groups=1`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`tags ${res.status}`))))
        .then((data) => { if (Array.isArray(data?.tagGroups) && data.tagGroups.length) setAllTagGroups(data.tagGroups); })
        .catch(() => { fullRequested.current = false; })
        .finally(() => setLoadingFull(false));
      return;
    }
    if (!fullDataUrl || fullRequested.current) return;
    fullRequested.current = true;
    setLoadingFull(true);
    fetch(fullDataUrl)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`directory ${res.status}`))))
      .then((payload) => {
        const data = decodeDirectory<ToolPick & Record<string, unknown>>(payload);
        if (!data) throw new Error('directory: unreadable response');
        setFull({ tools: data.tools, toolTagMap: data.toolTagMap, tagGroups: data.tagGroups.length ? data.tagGroups : firstTagGroups });
      })
      .catch(() => { fullRequested.current = false; })
      .finally(() => setLoadingFull(false));
  }, [fullDataUrl, searchUrl, firstTagGroups]);
  const [selectedTools, setSelectedTools] = useState<ToolPick[]>([]);
  const [categoryBeforeCompare, setCategoryBeforeCompare] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(defaultCategory);
  const [selectedSubcategory, setSelectedSubcategory] = useState(initialSubcategory || 'all');
  const [selectedPricing, setSelectedPricing] = useState(initialPricing || 'all');
  const [sortBy, setSortBy] = useState<SortOption>('rating');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(initialTagId ? [initialTagId] : []);
  const [freeTrialOnly, setFreeTrialOnly] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(!!initialTagId);
  const [expandedFilterGroups, setExpandedFilterGroups] = useState<Set<string>>(
    new Set(PRIMARY_GROUP_SLUGS)
  );
  const [showAllInGroup, setShowAllInGroup] = useState<Set<string>>(new Set());
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // The sidebar lists the biggest categories first and folds the rest, so Pricing stays in view on a laptop.
  const [allCategoriesShown, setAllCategoriesShown] = useState(false);
  const parentPillsRef = useRef<HTMLDivElement>(null);
  const subPillsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wheelHandler = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        (e.currentTarget as HTMLDivElement).scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };

    function addDragScroll(el: HTMLDivElement) {
      let isDown = false;
      let startX = 0;
      let scrollStart = 0;

      const onDown = (e: MouseEvent) => {
        isDown = true;
        startX = e.pageX;
        scrollStart = el.scrollLeft;
        el.style.cursor = 'grabbing';
        el.style.userSelect = 'none';
      };
      const onMove = (e: MouseEvent) => {
        if (!isDown) return;
        e.preventDefault();
        el.scrollLeft = scrollStart - (e.pageX - startX);
      };
      const onUp = () => {
        if (!isDown) return;
        isDown = false;
        el.style.cursor = 'grab';
        el.style.removeProperty('user-select');
      };

      el.style.cursor = 'grab';
      el.addEventListener('mousedown', onDown);
      el.addEventListener('mousemove', onMove);
      el.addEventListener('mouseup', onUp);
      el.addEventListener('mouseleave', onUp);
      return () => {
        el.style.removeProperty('cursor');
        el.removeEventListener('mousedown', onDown);
        el.removeEventListener('mousemove', onMove);
        el.removeEventListener('mouseup', onUp);
        el.removeEventListener('mouseleave', onUp);
      };
    }

    const opts = { passive: false } as AddEventListenerOptions;
    const el1 = parentPillsRef.current;
    const el2 = subPillsRef.current;
    el1?.addEventListener('wheel', wheelHandler, opts);
    el2?.addEventListener('wheel', wheelHandler, opts);
    const cleanDrag1 = el1 ? addDragScroll(el1) : undefined;
    const cleanDrag2 = el2 ? addDragScroll(el2) : undefined;
    return () => {
      el1?.removeEventListener('wheel', wheelHandler);
      el2?.removeEventListener('wheel', wheelHandler);
      cleanDrag1?.();
      cleanDrag2?.();
    };
  });

  // Get parent categories with counts
  const parentCategories = useMemo(() => {
    if (partial && facets) return facets.parentCategories;
    const catMap = new Map<string, { name: string; slug: string; count: number }>();
    picks.forEach(p => {
      const slug = p.parentCategorySlug || p.categorySlug;
      const name = p.parentCategory || p.category;
      const existing = catMap.get(slug);
      if (existing) {
        existing.count++;
      } else {
        catMap.set(slug, { name, slug, count: 1 });
      }
    });
    return Array.from(catMap.values()).sort((a, b) => b.count - a.count);
  }, [picks, partial, facets]);

  // Get subcategories for selected parent
  const subcategories = useMemo(() => {
    if (selectedCategory === 'all') return [];
    if (partial && facets) return facets.subcategoriesByParent[selectedCategory] || [];
    const subMap = new Map<string, { name: string; slug: string; count: number }>();
    picks.forEach(p => {
      const parentSlug = p.parentCategorySlug || p.categorySlug;
      if (parentSlug === selectedCategory) {
        const existing = subMap.get(p.categorySlug);
        if (existing) existing.count++;
        else subMap.set(p.categorySlug, { name: p.category, slug: p.categorySlug, count: 1 });
      }
    });
    return Array.from(subMap.values()).sort((a, b) => b.count - a.count);
  }, [picks, selectedCategory, partial, facets]);

  // Tag counts for the tools on this page (a category page shows fewer tools than the site-wide counts).
  const tagCounts = useMemo(() => {
    if (partial && facets) return new Map(facets.tagCounts);
    const counts = new Map<string, number>();
    for (const p of picks) for (const id of toolTagMap[p.id] || []) counts.set(id, (counts.get(id) || 0) + 1);
    return counts;
  }, [picks, toolTagMap, partial, facets]);

  const pricingModels = useMemo(() => {
    if (partial && facets) return facets.pricingModels;
    return Array.from(new Set(picks.map(p => p.pricing))).sort();
  }, [picks, partial, facets]);

  // Relevance search: index once per tool list, rank on every (deferred) keystroke.
  const tagNameById = useMemo(() => {
    const m = new Map<string, string>();
    for (const g of tagGroups) for (const t of g.tags) m.set(t.id, t.name);
    return m;
  }, [tagGroups]);
  const toolIndex = useMemo(
    () => indexTools(picks, (tool) => (toolTagMap[tool.id] || []).map((id) => tagNameById.get(id) || '').filter(Boolean)),
    [picks, toolTagMap, tagNameById],
  );
  const deferredQuery = useDeferredValue(searchQuery);
  const searchResult = useMemo(
    () => (deferredQuery.trim() ? searchTools(toolIndex, deferredQuery) : null),
    [toolIndex, deferredQuery],
  );

  // "Best match" only means something while searching (e.g. after "Clear all" it falls back to Top Rated).
  const effectiveSort: SortOption = sortBy === 'relevance' && !searchResult ? 'rating' : sortBy;

  // Filter and sort tools (the rules are shared with the server: lib/tools/filter.ts)
  const groupOfTag = useMemo(() => tagGroupIndex(tagGroups), [tagGroups]);
  const filteredTools = useMemo(
    () => filterAndSortTools(searchResult ? searchResult.tools : picks, {
      category: selectedCategory, subcategory: selectedSubcategory, pricing: selectedPricing,
      tagIds: selectedTagIds, freeTrialOnly, sort: effectiveSort,
    }, toolTagMap, groupOfTag),
    [picks, searchResult, selectedCategory, selectedSubcategory, selectedPricing, effectiveSort, selectedTagIds, freeTrialOnly, toolTagMap, groupOfTag],
  );

  // Until the full directory arrives, filters and other sorts can't be applied to the first tools alone: those
  // stay on screen (with a loading note) and the chosen filters apply as soon as everything is loaded.
  const filtersActive = !!searchQuery.trim() || selectedCategory !== defaultCategory
    || selectedSubcategory !== (initialSubcategory || 'all') || selectedPricing !== 'all'
    || selectedTagIds.length > 0 || freeTrialOnly || effectiveSort !== 'rating';
  // With pages, the first tools are one page of the default list; any other page needs the full directory too.
  const otherPage = !!paginate && page !== paginate.initialPage;
  /** Server mode: anything but the first page in the default order is asked from the server. */
  const needsRemote = serverMode && (filtersActive || otherPage);
  /** Names the search the server is asked for: what was typed, the filters, the order and the page. */
  const remoteQuery = useMemo(() => {
    const params = new URLSearchParams();
    const put = (k: string, v: string, fallback = '') => { if (v && v !== fallback) params.set(k, v); };
    put('q', searchQuery.trim());
    put('category', selectedCategory, 'all');
    put('sub', selectedSubcategory, 'all');
    put('pricing', selectedPricing, 'all');
    put('tags', selectedTagIds.join(','));
    put('trial', freeTrialOnly ? '1' : '');
    put('sort', effectiveSort, searchQuery.trim() ? 'relevance' : 'rating');
    if (page > 1) params.set('page', String(page));
    params.set('pageSize', String(pageSize));
    return params.toString();
  }, [searchQuery, selectedCategory, selectedSubcategory, selectedPricing, selectedTagIds, freeTrialOnly, effectiveSort, page, pageSize]);
  const waitingForFull = serverMode ? needsRemote && remote?.key !== remoteQuery : partial && (filtersActive || otherPage);

  useEffect(() => {
    if (serverMode) return;
    if (filtersActive || otherPage || (!paginate && visibleCount > firstPicks.length)) ensureFull();
  }, [serverMode, filtersActive, otherPage, paginate, visibleCount, firstPicks.length, ensureFull]);

  // Server mode: ask for the page. A short wait so typing sends one request, not one per letter; an answer for
  // an older search is dropped, so the list never jumps back.
  useEffect(() => {
    if (!searchUrl || !needsRemote) return;
    let stale = false;
    const timer = setTimeout(() => {
      fetch(`${searchUrl}?${remoteQuery}`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`tools search ${res.status}`))))
        .then((data) => {
          if (stale || !Array.isArray(data?.tools)) return;
          setRemote({ key: remoteQuery, tools: data.tools, total: Number(data.total) || 0, toolTagMap: data.toolTagMap ?? {}, relaxed: !!data.relaxed });
        })
        // Leave what is on screen; the next change of a filter tries again.
        .catch(() => {});
    }, 200);
    return () => { stale = true; clearTimeout(timer); };
  }, [searchUrl, needsRemote, remoteQuery]);

  // The tools on screen: one page, or (without pages) everything scrolled to so far.
  const visibleTools = useMemo(() => {
    // Server mode: the page the server sent (the last one stays up while the next loads).
    if (serverMode) return needsRemote ? remote?.tools ?? firstPicks : firstPicks;
    if (paginate) return partial ? firstPicks : filteredTools.slice((page - 1) * pageSize, page * pageSize);
    return (waitingForFull ? firstPicks : filteredTools).slice(0, visibleCount);
  }, [serverMode, needsRemote, remote, paginate, partial, page, pageSize, waitingForFull, firstPicks, filteredTools, visibleCount]);

  const matchingCount = serverMode
    ? (needsRemote ? (remote?.key === remoteQuery ? remote.total : null) : facets?.total ?? firstPicks.length)
    : partial ? (waitingForFull ? null : facets?.total ?? firstPicks.length) : filteredTools.length;
  const hasMore = !paginate && visibleCount < (matchingCount ?? firstPicks.length);
  const pageCount = paginate && matchingCount !== null ? Math.max(1, Math.ceil(matchingCount / pageSize)) : 1;

  // A page past the end (an old link, or filters that left fewer tools) falls back to the last one.
  useEffect(() => {
    if (paginate && matchingCount !== null && page > pageCount) setPage(pageCount);
  }, [paginate, matchingCount, page, pageCount]);

  const searchSuggestions = useMemo<SearchSuggestion[]>(() => {
    if (!searchQuery.trim()) return [];
    return (serverMode ? remote?.tools ?? [] : filteredTools).slice(0, 5).map((t) => ({
      key: t.id,
      title: t.name,
      subtitle: [t.category, t.pricing].filter(Boolean).join(' · '),
      logoUrl: t.logoUrl,
      href: `/tools/${t.slug}`,
    }));
  }, [searchQuery, filteredTools, serverMode, remote]);

  // Reset pagination when filters change
  const handleCategoryChange = (slug: string) => {
    setSelectedCategory(slug);
    setSelectedSubcategory('all'); // Reset subcategory when parent changes
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const handleSubcategoryChange = (slug: string) => {
    setSelectedSubcategory(slug);
    setVisibleCount(ITEMS_PER_PAGE);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    // Searching ranks by best match; clearing the search goes back to the default order.
    if (value.trim() && sortBy === 'rating') setSortBy('relevance');
    if (!value.trim() && sortBy === 'relevance') setSortBy('rating');
    setVisibleCount(ITEMS_PER_PAGE);
  };

  // "Best match" only means something while there is a search. However the search was emptied (the box, a chip,
  // Clear all), the order goes back to the default, so the address doesn't keep ?sort=relevance.
  useEffect(() => {
    if (!searchQuery.trim() && sortBy === 'relevance') setSortBy('rating');
  }, [searchQuery, sortBy]);

  const compareCategory = selectedTools.length > 0
    ? (selectedTools[0].parentCategorySlug || selectedTools[0].categorySlug)
    : null;

  const toggleTool = (tool: ToolPick, e: React.MouseEvent) => {
    e.preventDefault();
    if (selectedTools.find((t) => t.slug === tool.slug)) {
      const remaining = selectedTools.filter((t) => t.slug !== tool.slug);
      setSelectedTools(remaining);
      if (remaining.length === 0 && categoryBeforeCompare !== null) {
        setSelectedCategory(categoryBeforeCompare);
        setSelectedSubcategory('all');
        setCategoryBeforeCompare(null);
      }
    } else {
      const toolCat = tool.parentCategorySlug || tool.categorySlug;
      if (compareCategory && toolCat !== compareCategory) {
        setToastMessage("You can only compare tools in the same category.");
        setTimeout(() => setToastMessage(null), 3000);
        return;
      }
      if (selectedTools.length < 3) {
        if (selectedTools.length === 0) {
          setCategoryBeforeCompare(selectedCategory);
          setSelectedCategory(toolCat);
          setSelectedSubcategory('all');
          setVisibleCount(ITEMS_PER_PAGE);
        }
        setSelectedTools([...selectedTools, tool]);
      } else {
        setToastMessage("You can compare up to 3 tools at a time.");
        setTimeout(() => setToastMessage(null), 3000);
      }
    }
  };

  // Mirror the filters into the URL (replace, not push: filtering doesn't add history entries). The path is left
  // alone, since category pages put the subcategory there themselves.
  const filterQuery = useMemo(() => {
    const params = new URLSearchParams();
    const put = (k: string, v: string, fallback = '') => { if (v && v !== fallback) params.set(k, v); };
    put('q', searchQuery.trim());
    if (!scopeCategory) put('category', selectedCategory, 'all');
    if (!onSubcategoryChange) put('sub', selectedSubcategory, 'all');
    put('pricing', selectedPricing, 'all');
    put('tags', selectedTagIds.join(','));
    put('trial', freeTrialOnly ? '1' : '');
    put('sort', sortBy, searchQuery.trim() ? 'relevance' : 'rating');
    put('view', viewMode, 'grid');
    return params.toString();
  }, [searchQuery, selectedCategory, selectedSubcategory, selectedPricing, selectedTagIds, freeTrialOnly, sortBy, viewMode, scopeCategory, onSubcategoryChange]);
  /** The address of a page of the current list (page 1 has no `page`). */
  const pageHref = useCallback((n: number) => {
    const params = new URLSearchParams(filterQuery);
    if (n > 1) params.set('page', String(n));
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  }, [filterQuery, pathname]);
  /** The page number came with the link, so the filters arriving with it must not send the list back to page 1. */
  const keepPageOnce = useRef(false);

  // Filters live in the URL, so Back from a tool, a refresh or a shared link shows the same list. They are read
  // after mounting (category pages are pre-rendered, so the server can't know them), and the URL isn't written
  // until it has been read.
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const q = sp.get('q');
    if (q) setSearchQuery(q);
    if (!scopeCategory && sp.get('category')) setSelectedCategory(sp.get('category')!);
    if (!onSubcategoryChange && sp.get('sub')) setSelectedSubcategory(sp.get('sub')!);
    if (sp.get('pricing')) setSelectedPricing(sp.get('pricing')!);
    const s = sp.get('sort');
    if (s && SORT_OPTIONS.includes(s as SortOption)) setSortBy(s as SortOption);
    else if (q) setSortBy('relevance');
    if (sp.get('view') === 'list') setViewMode('list');
    const tags = sp.get('tags')?.split(',').filter(Boolean);
    if (tags?.length) setSelectedTagIds(tags);
    // Older links name one tag by slug (?tag=chatbots); it may only be in the full tag list.
    const tagSlug = sp.get('tag');
    if (!tags?.length && tagSlug) { pendingTagSlug.current = tagSlug; ensureFull(); }
    if (sp.get('trial') === '1') setFreeTrialOnly(true);
    const linkedPage = paginate ? parseInt(sp.get('page') || '', 10) : NaN;
    if (linkedPage > 1) {
      setPage(linkedPage);
      keepPageOnce.current = ['q', 'category', 'sub', 'pricing', 'sort', 'tags', 'trial'].some((k) => sp.get(k));
    }
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const slug = pendingTagSlug.current;
    const tag = slug ? tagGroups.flatMap((g) => g.tags).find((t) => t.slug === slug) : undefined;
    if (!tag) return;
    pendingTagSlug.current = null;
    setSelectedTagIds([tag.id]);
    setShowMoreFilters(true);
  }, [tagGroups]);

  // Skip the first run: it happens with the defaults, before the URL's filters above are applied.
  const firstSync = useRef(true);
  const lastFilterQuery = useRef('');
  useEffect(() => {
    if (firstSync.current) { firstSync.current = false; return; }
    // Changing a filter starts again at page 1 (but not the view, which shows the same tools).
    const sameTools = (q: string) => { const x = new URLSearchParams(q); x.delete('view'); return x.toString(); };
    let nextPage = page;
    if (paginate && sameTools(filterQuery) !== sameTools(lastFilterQuery.current)) {
      if (keepPageOnce.current) keepPageOnce.current = false;
      else { nextPage = 1; if (page !== 1) setPage(1); }
    }
    lastFilterQuery.current = filterQuery;
    const url = paginate ? pageHref(nextPage) : `${window.location.pathname}${filterQuery ? `?${filterQuery}` : ''}`;
    if (url !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, '', url);
  }, [filterQuery, page, paginate, pageHref]);

  const goToPage = (n: number) => {
    setPage(n);
    const top = listTopRef.current;
    if (top) window.scrollTo({ top: top.getBoundingClientRect().top + window.scrollY - 140, behavior: 'auto' });
  };

  // Back from a tool (or a refresh) shows as many tools as before, at the same scroll position.
  useListRestore('tools', filterQuery, visibleCount, (n) => setVisibleCount(Math.max(ITEMS_PER_PAGE, Math.min(n, 2000))));

  const onSubcategoryChangeRef = useRef(onSubcategoryChange);
  onSubcategoryChangeRef.current = onSubcategoryChange;
  useEffect(() => { onSubcategoryChangeRef.current?.(selectedSubcategory); }, [selectedSubcategory]);

  // Sticky search & filter bar (same behaviour as the startups directory).
  const resultsRow = (
        <div className="flex items-center justify-between gap-3 text-[13px] sm:text-sm text-gray-500 dark:text-gray-400 font-jakarta">
          <p aria-live="polite">
            {matchingCount === null ? (
              <span className="inline-flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> {serverMode ? 'Finding tools…' : 'Loading all tools…'}</span>
            ) : (
              <>
                {paginate && matchingCount > 0 ? (
                  <>Showing <span className="font-semibold sm:font-bold text-navy dark:text-white">{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, matchingCount)}</span> of <span className="font-semibold sm:font-bold text-navy dark:text-white">{matchingCount.toLocaleString('en-IN')}</span> {matchingCount === 1 ? 'tool' : 'tools'}</>
                ) : (
                  <>Found <span className="font-semibold sm:font-bold text-navy dark:text-white">{matchingCount}</span> {matchingCount === 1 ? 'tool' : 'tools'}</>
                )}
                {hasMore && <span className="ml-1 text-gray-400">· showing {Math.min(visibleCount, visibleTools.length)}</span>}
              </>
            )}
          </p>
          <div role="group" aria-label="View" className="flex items-center gap-1.5">
            <button
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`btn-icon w-8 h-8 sm:w-9 sm:h-9 ${viewMode === 'grid' ? 'btn-icon-active' : ''}`}
              aria-label="Grid view"
            >
              <Grid3X3 className="w-4 h-4" />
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
  );

  const barAnchorRef = useRef<HTMLDivElement>(null);
  const bar = useHeadroomBar(barAnchorRef, showMoreFilters || searchOpen || sheetOpen);

  // A link with a tag opens the inline panel on desktop; phones use the sheet instead, so the bar can still hide.
  useEffect(() => {
    if (!window.matchMedia('(min-width: 640px)').matches) setShowMoreFilters(false);
  }, []);

  // A tag picked from a link may not be among the few tags sent with the first page: fetch the tag names for it.
  useEffect(() => {
    if (serverMode && selectedTagIds.length > 0) ensureFull();
  }, [serverMode, selectedTagIds, ensureFull]);

  // Opening the filters shows every tag ("show all"), so fetch the full directory then.
  useEffect(() => {
    if (showMoreFilters || sheetOpen || showAllInGroup.size > 0) ensureFull();
  }, [showMoreFilters, sheetOpen, showAllInGroup, ensureFull]);

  const clearAllFilters = () => { setSearchQuery(''); setSelectedCategory(defaultCategory); setSelectedSubcategory('all'); setSelectedPricing('all'); setSelectedTagIds([]); setFreeTrialOnly(false); setVisibleCount(ITEMS_PER_PAGE); };
  const filterCount = selectedTagIds.length + (selectedPricing !== 'all' ? 1 : 0) + (freeTrialOnly ? 1 : 0);
  const toggleTag = (id: string) => {
    setSelectedTagIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    setVisibleCount(ITEMS_PER_PAGE);
  };
  const sheetRows: FilterRow[] = [
    {
      key: 'sort', label: 'Sort by', value: effectiveSort, defaultValue: searchQuery.trim() ? 'relevance' : 'rating', onChange: v => setSortBy(v as SortOption),
      options: [
        ...(searchQuery.trim() ? [{ value: 'relevance', label: 'Best match' }] : []),
        { value: 'rating', label: 'Top Rated' }, { value: 'upvotes', label: 'Most Upvoted' }, { value: 'newest', label: 'Newest First' }, { value: 'name', label: 'A → Z' },
      ],
    },
    {
      key: 'pricing', label: 'Pricing', value: selectedPricing === 'all' ? '' : selectedPricing, onChange: v => { setSelectedPricing(v || 'all'); setVisibleCount(ITEMS_PER_PAGE); },
      options: [{ value: '', label: 'All Pricing' }, ...pricingModels.map(p => ({ value: p, label: p.charAt(0) + p.slice(1).toLowerCase().replace(/_/g, ' ') }))],
    },
    { kind: 'toggle', key: 'trial', label: 'Free trial only', checked: freeTrialOnly, onChange: v => { setFreeTrialOnly(v); setVisibleCount(ITEMS_PER_PAGE); } },
    ...tagGroups.flatMap((group): FilterRow[] => {
      const tags = group.tags.filter((t: TagItem) => (tagCounts.get(t.id) || 0) > 0 || selectedTagIds.includes(t.id));
      if (tags.length === 0) return [];
      return [{
        kind: 'multi', key: `tag-${group.id}`, label: group.name, values: selectedTagIds.filter(id => tags.some((t: TagItem) => t.id === id)), onToggle: toggleTag,
        options: tags.map((t: TagItem) => ({ value: t.id, label: (tagCounts.get(t.id) || 0) > 0 ? `${t.name} (${tagCounts.get(t.id)})` : t.name })),
      }];
    }),
  ];
  const scrollToResults = bar.scrollToResults;

  // Category tiles above the list filter it here, then bring the results into view (see CategoryTileLink).
  const categoryChangeRef = useRef(handleCategoryChange);
  categoryChangeRef.current = handleCategoryChange;
  useEffect(() => {
    if (scopeCategory) return;
    const onTile = (e: Event) => {
      const slug = (e as CustomEvent<string>).detail;
      if (!parentCategories.some((c) => c.slug === slug)) return; // unknown here: let the link open the category page
      e.preventDefault();
      categoryChangeRef.current(slug);
      const anchor = barAnchorRef.current;
      if (anchor) window.scrollTo({ top: anchor.getBoundingClientRect().top + window.scrollY - bar.headerOffset, behavior: 'smooth' });
    };
    window.addEventListener(TOOLS_CATEGORY_EVENT, onTile);
    return () => window.removeEventListener(TOOLS_CATEGORY_EVENT, onTile);
  }, [scopeCategory, parentCategories, bar.headerOffset]);

  // Desktop: once the bar is stuck, it folds to one row (search, Filters, Sort) while scrolling down, and opens up
  // again on a deliberate scroll up. Phones and tablets already hide the whole bar on the way down.
  //
  // The fold changes no sizes: the bar keeps its height, the category pills and count row fade out, the search strip
  // (search, Filters, Sort, the Search button) slides up into their place, and the background is clipped to that line. Only transform, opacity and
  // clip-path animate, so nothing on the page moves and the browser never has to correct the scroll (which, when the
  // bar resized itself, made it shake).
  const [isDesktop, setIsDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setIsDesktop(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const compact = isDesktop && bar.stuck && !bar.scrollingUp && !showMoreFilters && !searchOpen;

  const barRef = useRef<HTMLDivElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const searchRowRef = useRef<HTMLDivElement>(null);
  const [fold, setFold] = useState<{ lift: number; clip: number } | null>(null);
  const compactRef = useRef(compact);
  compactRef.current = compact;
  useEffect(() => {
    const barEl = barRef.current;
    if (!barEl) return;
    // Measured in the open layout (transforms don't change these sizes), so the folded positions are exact.
    const measure = () => {
      if (compactRef.current) return;
      const s = searchRowRef.current?.getBoundingClientRect();
      const bRect = barEl.getBoundingClientRect();
      if (!s || !s.width) return;
      const p = pillsRef.current?.getBoundingClientRect();
      const top = p && p.height ? p.top + 12 : s.top; // where the single row sits: the pills' first line
      const lift = s.top - top;
      const clip = Math.max(0, bRect.bottom - (top + s.height + 10));
      setFold({ lift, clip });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(barEl);
    return () => ro.disconnect();
  }, []);
  const folded = compact && !!fold;
  // The filter sidebar sticks just under the search bar, so its top is never hidden behind it.
  const [barHeight, setBarHeight] = useState(96);
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBarHeight(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // An even ease: a front-loaded curve covers most of the distance in the first frame, which reads as a jump.
  const FOLD = '320ms cubic-bezier(0.4, 0, 0.2, 1)';
  const filterKey = [searchQuery, selectedCategory, selectedSubcategory, selectedPricing, sortBy, freeTrialOnly, selectedTagIds.join(',')].join('|');
  const prevFilterKey = useRef(filterKey);
  useEffect(() => {
    if (prevFilterKey.current === filterKey) return;
    prevFilterKey.current = filterKey;
    scrollToResults();
  }, [filterKey, scrollToResults]);

  return (
    <div className="relative">
      {/* Toast notification */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-gray-900 dark:bg-white text-white dark:text-gray-900 px-4 py-2.5 rounded-xl shadow-xl text-sm font-jakarta font-semibold animate-fade-in">
          {toastMessage}
        </div>
      )}

      {/* ── Search & filter bar: sticks under the site header (hides on scroll down on small screens) ── */}
      <div ref={barAnchorRef} aria-hidden className="h-0" />
      <div
        ref={barRef}
        style={{
          top: bar.headerOffset,
          transform: bar.hidden ? `translate3d(0, calc(-100% - ${bar.headerOffset}px), 0)` : 'translate3d(0, 0, 0)',
          transition: 'transform 360ms cubic-bezier(0.32, 0.72, 0, 1)',
        }}
        className={`sticky z-40 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2 sm:pt-0 sm:pb-2 mb-0 sm:mb-2 flex flex-col gap-2 sm:block will-change-transform motion-reduce:!transition-none ${folded ? 'pointer-events-none' : ''}`}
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
      {(!scopeCategory || subcategories.length > 1) && (
      <div ref={pillsRef} className={`order-2 sm:order-none min-w-0 sm:transition-opacity sm:duration-200 motion-reduce:transition-none${sidebar ? ' lg:hidden' : ''}`} style={folded ? { opacity: 0 } : undefined} inert={folded ? true : undefined}>
      <div className="min-w-0 sm:pt-3">
        {/* Parent category pills */}
        {!scopeCategory && (
        <div className="relative">
        <div ref={parentPillsRef} className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 py-1 -my-1 sm:m-0 sm:px-0 sm:pt-0 sm:pb-1 sm:pr-8" style={{ WebkitOverflowScrolling: 'touch' }}>
          <button
            onClick={() => handleCategoryChange('all')}
            className={`relative shrink-0 h-8 sm:h-auto px-3 sm:px-4 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-bold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
              selectedCategory === 'all'
                ? 'bg-brand text-white sm:shadow-sm'
                : 'bg-gray-200/60 sm:bg-gray-100 dark:bg-gray-800 text-gray-700 sm:text-gray-600 dark:text-gray-300 sm:dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            All ({partial && facets ? facets.total : picks.length})
          </button>
          {parentCategories.map(cat => (
            <button
              key={cat.slug}
              onClick={() => handleCategoryChange(cat.slug)}
              className={`relative shrink-0 h-8 sm:h-auto px-3 sm:px-4 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-bold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
                selectedCategory === cat.slug
                  ? 'bg-brand text-white sm:shadow-sm'
                  : 'bg-gray-200/60 sm:bg-gray-100 dark:bg-gray-800 text-gray-700 sm:text-gray-600 dark:text-gray-300 sm:dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
        <div className="absolute right-0 top-0 bottom-0 w-10 bg-gradient-to-l from-gray-50 dark:from-gray-950 pointer-events-none sm:hidden" />
        </div>
        )}

        {/* Subcategory pills (shown when a parent is selected) */}
        {selectedCategory !== 'all' && subcategories.length > 1 && (
          <div ref={subPillsRef} className={`flex items-center gap-1.5 sm:gap-2 ${scopeCategory ? '' : 'mt-2'} overflow-x-auto scrollbar-hide -mx-4 px-4 py-1 -mb-1 sm:mx-0 sm:px-0 sm:pt-0 sm:pb-1 sm:mb-0`} style={{ WebkitOverflowScrolling: 'touch' }}>
            <button
              onClick={() => handleSubcategoryChange('all')}
              className={`relative shrink-0 h-8 sm:h-auto px-3 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
                selectedSubcategory === 'all'
                  ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900'
                  : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
            >
              {scopeCategory ? 'All' : `All in ${parentCategories.find(c => c.slug === selectedCategory)?.name || 'category'}`} ({parentCategories.find(c => c.slug === selectedCategory)?.count ?? picks.length})
            </button>
            {subcategories.map(sub => (
              <button
                key={sub.slug}
                onClick={() => handleSubcategoryChange(sub.slug)}
                className={`relative shrink-0 h-8 sm:h-auto px-3 sm:py-1.5 rounded-full text-[13px] sm:text-xs font-medium sm:font-semibold font-jakarta before:absolute before:inset-x-0 before:-inset-y-1 sm:before:hidden transition-colors duration-200 ${
                  selectedSubcategory === sub.slug
                    ? 'bg-gray-900 dark:bg-white text-white dark:text-gray-900'
                    : 'bg-gray-50 dark:bg-gray-800 text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
              >
                {sub.name} ({sub.count})
              </button>
            ))}
          </div>
        )}
      </div>
      </div>
      )}

      {/* ── Search + Filters + Sort + View Toggle ── */}
      <div className="order-1 sm:order-none sm:pt-3 sm:space-y-3">
        {/* One strip, the same as AI Jobs and AI Startups: search, Filters, Sort and the Search button (phones: search and
            the filter button) */}
        <div
          ref={searchRowRef}
          className="flex items-start sm:items-center gap-2 sm:gap-3 sm:rounded-lg sm:border sm:border-gray-200 dark:sm:border-gray-700 sm:bg-white dark:sm:bg-gray-900 sm:p-2 pointer-events-auto motion-reduce:!transition-none"
          style={isDesktop ? { transform: folded ? `translate3d(0, ${-fold!.lift}px, 0)` : 'translate3d(0, 0, 0)', transition: `transform ${FOLD}` } : undefined}
        >
        <div className="flex-1 min-w-0">
        <SmartSearchBox
          value={searchQuery}
          onChange={handleSearchChange}
          noun="AI tools"
          examples={TOOL_EXAMPLES}
          suggestions={searchSuggestions}
          resultCount={searchQuery.trim() && !waitingForFull ? (serverMode ? matchingCount : filteredTools.length) : null}
          chips={searchResult?.understood.chips}
          relaxed={serverMode ? (needsRemote ? remote?.relaxed : false) : searchResult?.relaxed}
          onRemoveChip={(chip) => handleSearchChange(removeChipFromQuery(searchQuery, chip))}
          onOpenChange={(open) => { setSearchOpen(open); if (open) ensureFull(); }}
          look="filled"
        />
        </div>
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          aria-haspopup="dialog"
          aria-label={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
          className={`sm:hidden relative shrink-0 w-10 h-10 flex items-center justify-center rounded-md border transition-colors duration-200 active:scale-95 motion-reduce:active:scale-100 ${
            filterCount > 0 || (sortBy !== 'rating' && sortBy !== 'relevance')
              ? 'border-brand bg-brand/5 text-brand'
              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden />
          {filterCount > 0 && <span className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center bg-brand text-white text-xs font-bold rounded-full">{filterCount}</span>}
        </button>
        <div className="hidden sm:flex items-center gap-2 sm:gap-3 shrink-0">
          {/* Filters Button */}
          <button
            onClick={() => setShowMoreFilters(!showMoreFilters)}
            className={`${sidebar ? 'lg:hidden ' : ''}flex items-center justify-center gap-1.5 sm:gap-2 h-11 px-4 rounded-md border font-jakarta text-sm font-semibold transition-all select-none ${
              showMoreFilters || selectedTagIds.length > 0 || selectedPricing !== 'all' || freeTrialOnly
                ? 'border-brand bg-brand/5 text-brand shadow-sm'
                : 'border-transparent bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>Filters</span>
            {(selectedTagIds.length + (selectedPricing !== 'all' ? 1 : 0) + (freeTrialOnly ? 1 : 0)) > 0 && (
              <span className="w-5 h-5 flex items-center justify-center bg-brand text-white text-xs font-bold rounded-full">
                {selectedTagIds.length + (selectedPricing !== 'all' ? 1 : 0) + (freeTrialOnly ? 1 : 0)}
              </span>
            )}
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showMoreFilters ? 'rotate-180' : ''}`} />
          </button>

          {/* Sort Dropdown */}
          <div className="relative">
            <select
              value={effectiveSort}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className={`appearance-none flex items-center gap-1.5 sm:gap-2 h-11 pl-9 pr-8 rounded-md border font-jakarta text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer ${
                sortBy !== 'rating' && sortBy !== 'relevance'
                  ? 'border-brand bg-brand/5 text-brand shadow-sm'
                  : 'border-transparent bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
              }`}
            >
              {searchQuery.trim() && <option value="relevance">Best match</option>}
              <option value="rating">Top Rated</option>
              <option value="upvotes">Most Upvoted</option>
              <option value="newest">Newest First</option>
              <option value="name">A → Z</option>
            </select>
            <svg className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 sm:w-4 sm:h-4 text-gray-400 pointer-events-none" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" /></svg>
            <ChevronDown className="absolute right-1.5 sm:right-2.5 top-1/2 -translate-y-1/2 w-3 h-3 sm:w-3.5 sm:h-3.5 text-gray-400 pointer-events-none" />
          </div>


          {/* Clear Filters */}
          {(searchQuery || selectedCategory !== 'all' || selectedPricing !== 'all' || selectedTagIds.length > 0 || freeTrialOnly) && (
            <button
              onClick={() => { setSearchQuery(''); setSelectedCategory(defaultCategory); setSelectedSubcategory('all'); setSelectedPricing('all'); setSelectedTagIds([]); setFreeTrialOnly(false); setVisibleCount(ITEMS_PER_PAGE); }}
              className="shrink-0 px-2 py-2 rounded-md text-xs font-semibold text-brand hover:bg-brand/5 transition-colors font-jakarta active:scale-95"
            >
              Clear all
            </button>
          )}

          {/* Same as "Search jobs": results already follow the text as it's typed, so this closes the suggestions and
              brings the results into view. */}
          <button type="button"
            onClick={() => { (document.activeElement as HTMLElement | null)?.blur(); scrollToResults(); }}
            className="inline-flex items-center h-11 px-6 rounded-md bg-brand text-white font-sora font-bold text-sm hover:bg-brand/90 transition-colors shrink-0">
            Search tools
          </button>
        </div>
        </div>

        <div className="hidden sm:block transition-opacity duration-200 motion-reduce:transition-none" style={folded ? { opacity: 0 } : undefined} inert={folded ? true : undefined}>
          {resultsRow}
        </div>
      </div>

      {/* ── FILTERS PANEL ── */}
      {tagGroups.length > 0 && (showMoreFilters || selectedTagIds.length > 0 || selectedPricing !== 'all' || freeTrialOnly) && (
        <div className={`order-3 sm:order-none min-w-0 sm:pt-3 transition-opacity duration-200 motion-reduce:transition-none${sidebar ? ' lg:hidden' : ''}`} style={folded ? { opacity: 0 } : undefined} inert={folded ? true : undefined}>
          {/* Active filter chips */}
          {(selectedTagIds.length > 0 || selectedPricing !== 'all' || freeTrialOnly) && (
            <div className="flex flex-wrap items-center gap-1.5 mb-3">
              <span className="text-xs text-gray-500 font-jakarta mr-1">Active:</span>
              {selectedPricing !== 'all' && (
                <button
                  onClick={() => { setSelectedPricing('all'); setVisibleCount(ITEMS_PER_PAGE); }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-brand/10 border border-brand/20 text-brand rounded-full text-xs font-jakarta font-semibold hover:bg-brand/20 transition-colors"
                >
                  {selectedPricing}
                  <X className="w-3 h-3" />
                </button>
              )}
              {freeTrialOnly && (
                <button
                  onClick={() => { setFreeTrialOnly(false); setVisibleCount(ITEMS_PER_PAGE); }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-teal-50 dark:bg-teal-900/20 border border-teal-200 dark:border-teal-700 text-teal-700 dark:text-teal-400 rounded-full text-xs font-jakarta font-semibold hover:bg-teal-100 transition-colors"
                >
                  Free Trial
                  <X className="w-3 h-3" />
                </button>
              )}
              {selectedTagIds.map(tagId => {
                const tag = tagGroups.flatMap(g => g.tags).find((t: TagItem) => t.id === tagId);
                if (!tag) return null;
                return (
                  <button
                    key={tagId}
                    onClick={() => { setSelectedTagIds(prev => prev.filter(id => id !== tagId)); setVisibleCount(ITEMS_PER_PAGE); }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-brand/10 border border-brand/20 text-brand rounded-full text-xs font-jakarta font-semibold hover:bg-brand/20 transition-colors"
                  >
                    {tag.name}
                    <X className="w-3 h-3" />
                  </button>
                );
              })}
              <button
                onClick={() => { setSelectedPricing('all'); setFreeTrialOnly(false); setSelectedTagIds([]); setVisibleCount(ITEMS_PER_PAGE); }}
                className="text-xs text-red-500 hover:text-red-600 font-semibold font-jakarta ml-1"
              >
                Clear all
              </button>
            </div>
          )}

          {/* Expanded filter panel */}
          {showMoreFilters && (
            <div className="hidden sm:block mt-3 p-4 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-2xl space-y-3 max-h-[45vh] overflow-y-auto overscroll-contain">
              {/* Pricing & Free Trial */}
              <div className="border-b border-gray-100 dark:border-gray-800 pb-3">
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wide font-jakarta">Pricing</label>
                  <select
                    value={selectedPricing}
                    onChange={(e) => { setSelectedPricing(e.target.value); setVisibleCount(ITEMS_PER_PAGE); }}
                    className="w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-brand cursor-pointer"
                  >
                    <option value="all">All Pricing</option>
                    {pricingModels.map((pricing) => (
                      <option key={pricing} value={pricing}>{pricing}</option>
                    ))}
                  </select>
                  <button
                    onClick={() => { setFreeTrialOnly(!freeTrialOnly); setVisibleCount(ITEMS_PER_PAGE); }}
                    className={`self-start px-3 py-1.5 rounded-lg border text-xs font-semibold font-jakarta transition-all active:scale-95 ${
                      freeTrialOnly
                        ? 'bg-teal-50 dark:bg-teal-900/20 border-teal-300 dark:border-teal-700 text-teal-700 dark:text-teal-400'
                        : 'border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:border-teal-300'
                    }`}
                  >
                    Free Trial Only
                  </button>
                </div>
              </div>

              {tagGroups.map(group => {
                const isExpanded = expandedFilterGroups.has(group.slug);
                const activeTags = group.tags.filter((t: TagItem) => (tagCounts.get(t.id) || 0) > 0 || selectedTagIds.includes(t.id));
                const visibleTags = showAllInGroup.has(group.id)
                  ? activeTags
                  : activeTags.slice(0, group.maxVisibleDefault);
                const hasMore = activeTags.length > group.maxVisibleDefault;
                const selectedInGroup = group.tags.filter((t: TagItem) => selectedTagIds.includes(t.id)).length;

                return (
                  <div key={group.id} className="border-b border-gray-100 dark:border-gray-800 last:border-0 pb-3 last:pb-0">
                    <button
                      onClick={() => {
                        setExpandedFilterGroups(prev => {
                          const next = new Set(prev);
                          if (next.has(group.slug)) next.delete(group.slug);
                          else next.add(group.slug);
                          return next;
                        });
                      }}
                      className="w-full flex items-center justify-between py-1"
                    >
                      <div className="flex items-center gap-2">
                        {isExpanded ? <ChevronDown className="w-3 h-3 text-gray-400" /> : <ChevronRight className="w-3 h-3 text-gray-400" />}
                        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300 font-jakarta">{group.name}</span>
                      </div>
                      {selectedInGroup > 0 && (
                        <span className="text-xs font-bold bg-brand/10 text-brand px-1.5 py-0.5 rounded-full">{selectedInGroup}</span>
                      )}
                    </button>
                    {isExpanded && (
                      <div className="flex flex-wrap gap-1.5 mt-2 pl-5">
                        {visibleTags.map((tag: TagItem) => {
                          const isSelected = selectedTagIds.includes(tag.id);
                          return (
                            <button
                              key={tag.id}
                              onClick={() => {
                                setSelectedTagIds(prev =>
                                  isSelected ? prev.filter(id => id !== tag.id) : [...prev, tag.id]
                                );
                                setVisibleCount(ITEMS_PER_PAGE);
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-jakarta transition-all border ${
                                isSelected
                                  ? 'bg-brand/10 border-brand/30 text-brand font-semibold'
                                  : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-brand/30 hover:text-brand'
                              }`}
                            >
                              {tag.name}
                              {(tagCounts.get(tag.id) || 0) > 0 && <span className="text-xs text-gray-400 ml-0.5">({tagCounts.get(tag.id)})</span>}
                            </button>
                          );
                        })}
                        {hasMore && (
                          <button
                            onClick={() => setShowAllInGroup(prev => {
                              const next = new Set(prev);
                              if (next.has(group.id)) next.delete(group.id);
                              else next.add(group.id);
                              return next;
                            })}
                            className="text-xs font-jakarta font-semibold text-brand hover:underline px-2 py-1"
                          >
                            {showAllInGroup.has(group.id) ? 'Show less' : `Show all ${activeTags.length}`}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      </div>

      <div className="sm:hidden mt-2.5 mb-2.5">{resultsRow}</div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filters"
        flush
        headerAction={(filterCount > 0 || (sortBy !== 'rating' && sortBy !== 'relevance') || searchQuery || selectedCategory !== defaultCategory) ? (
          <button type="button" onClick={clearAllFilters} className="min-h-[44px] px-2 text-sm font-semibold text-brand font-jakarta">Clear all</button>
        ) : null}
        footer={(
          <button type="button" onClick={() => setSheetOpen(false)} className="w-full min-h-[48px] rounded-xl bg-brand text-white font-jakarta font-bold text-[15px] active:scale-[0.98] transition-transform duration-150 motion-reduce:transition-none">
            {matchingCount === null ? 'Show tools' : `Show ${matchingCount} ${matchingCount === 1 ? 'tool' : 'tools'}`}
          </button>
        )}
      >
        <FilterList sheetOpen={sheetOpen} rows={sheetRows} />
      </BottomSheet>

      <div className={sidebar ? 'lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-6' : undefined}>
      {sidebar && (
        <aside
          aria-label="Filters"
          onPointerEnter={ensureFull}
          onFocusCapture={ensureFull}
          style={{ top: bar.headerOffset + barHeight + 12, maxHeight: `calc(100vh - ${bar.headerOffset + barHeight + 28}px)` }}
          className="hidden lg:block sticky overflow-y-auto overflow-x-hidden overscroll-contain rounded-lg border border-gray-100 dark:border-gray-800 bg-white dark:bg-gray-900 p-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-sora font-bold text-sm text-navy dark:text-white">Filters</h2>
            {(filterCount > 0 || selectedCategory !== defaultCategory || selectedSubcategory !== 'all' || searchQuery) && (
              <button type="button" onClick={clearAllFilters} className="text-xs font-semibold text-brand hover:underline font-jakarta">Clear all</button>
            )}
          </div>

          {!scopeCategory && (
            <fieldset className="min-w-0 mt-4">
              <legend className="mb-1.5 text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 font-jakarta">Category</legend>
              {[{ slug: 'all', name: 'All categories', count: partial && facets ? facets.total : picks.length }, ...parentCategories].map((cat, idx) => {
                const on = selectedCategory === cat.slug;
                if (!allCategoriesShown && idx > SIDEBAR_CATEGORIES && !on) return null;
                return (
                  <div key={cat.slug}>
                    <label className={`flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[13px] font-jakarta transition-colors ${on ? 'font-semibold text-navy dark:text-white' : 'text-gray-600 dark:text-gray-400 hover:text-navy dark:hover:text-white'}`}>
                      <input type="radio" name="tools-category" checked={on} onChange={() => handleCategoryChange(cat.slug)} className="h-3.5 w-3.5 shrink-0 accent-[var(--brand-color,#FF3131)]" />
                      <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                      <span className="tabular-nums text-xs text-gray-400">{cat.count}</span>
                    </label>
                    {on && cat.slug !== 'all' && subcategories.length > 1 && (
                      <div className="mb-1 ml-[22px] border-l border-gray-100 dark:border-gray-800 pl-2">
                        {[{ slug: 'all', name: 'All', count: cat.count }, ...subcategories].map((sub) => {
                          const subOn = selectedSubcategory === sub.slug;
                          return (
                            <button key={sub.slug} type="button" aria-pressed={subOn} onClick={() => handleSubcategoryChange(sub.slug)}
                              className={`flex min-h-[28px] w-full items-center gap-2 rounded px-1.5 text-left text-xs font-jakarta transition-colors ${subOn ? 'font-semibold text-brand' : 'text-gray-500 dark:text-gray-400 hover:text-navy dark:hover:text-white'}`}>
                              <span className="min-w-0 flex-1 truncate">{sub.name}</span>
                              <span className="tabular-nums text-gray-400">{sub.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
              {parentCategories.length > SIDEBAR_CATEGORIES && (
                <button
                  type="button"
                  onClick={() => setAllCategoriesShown((v) => !v)}
                  aria-expanded={allCategoriesShown}
                  className="mt-1 px-1.5 text-xs font-semibold text-brand hover:underline font-jakarta"
                >
                  {allCategoriesShown ? 'Show fewer' : `Show all ${parentCategories.length} categories`}
                </button>
              )}
            </fieldset>
          )}

          <fieldset className="min-w-0 mt-4 border-t border-gray-100 dark:border-gray-800 pt-4">
            <legend className="float-left mb-1.5 w-full text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 font-jakarta">Pricing</legend>
            {['all', ...pricingModels].map((pricing) => {
              const on = selectedPricing === pricing;
              return (
                <label key={pricing} className={`flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[13px] font-jakarta transition-colors ${on ? 'font-semibold text-navy dark:text-white' : 'text-gray-600 dark:text-gray-400 hover:text-navy dark:hover:text-white'}`}>
                  <input type="radio" name="tools-pricing" checked={on} onChange={() => { setSelectedPricing(pricing); setVisibleCount(ITEMS_PER_PAGE); }} className="h-3.5 w-3.5 shrink-0 accent-[var(--brand-color,#FF3131)]" />
                  <span className="capitalize">{pricing === 'all' ? 'Any price' : pricing.replace(/_/g, ' ').toLowerCase()}</span>
                </label>
              );
            })}
            <label className={`mt-1 flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[13px] font-jakarta transition-colors ${freeTrialOnly ? 'font-semibold text-navy dark:text-white' : 'text-gray-600 dark:text-gray-400 hover:text-navy dark:hover:text-white'}`}>
              <input type="checkbox" checked={freeTrialOnly} onChange={(e) => { setFreeTrialOnly(e.target.checked); setVisibleCount(ITEMS_PER_PAGE); }} className="h-3.5 w-3.5 shrink-0 rounded accent-[var(--brand-color,#FF3131)]" />
              Has a free trial
            </label>
          </fieldset>

          {tagGroups.map((group) => {
            const isExpanded = expandedFilterGroups.has(group.slug);
            const activeTags = group.tags.filter((t: TagItem) => (tagCounts.get(t.id) || 0) > 0 || selectedTagIds.includes(t.id));
            if (activeTags.length === 0) return null;
            const showAll = showAllInGroup.has(group.id);
            const visibleTags = showAll ? activeTags : activeTags.slice(0, Math.min(group.maxVisibleDefault, 6));
            const selectedInGroup = group.tags.filter((t: TagItem) => selectedTagIds.includes(t.id)).length;
            return (
              <div key={group.id} className="mt-4 border-t border-gray-100 dark:border-gray-800 pt-3">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedFilterGroups((prev) => { const next = new Set(prev); if (next.has(group.slug)) next.delete(group.slug); else next.add(group.slug); return next; })}
                  className="flex w-full items-center justify-between gap-2 py-1 text-left"
                >
                  <span className="text-xs font-bold uppercase tracking-wide text-gray-400 dark:text-gray-500 font-jakarta">{group.name}</span>
                  <span className="flex items-center gap-1.5">
                    {selectedInGroup > 0 && <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[11px] font-bold text-brand">{selectedInGroup}</span>}
                    <ChevronDown className={`h-3.5 w-3.5 text-gray-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} aria-hidden />
                  </span>
                </button>
                {isExpanded && (
                  <div className="mt-1">
                    {visibleTags.map((tag: TagItem) => {
                      const on = selectedTagIds.includes(tag.id);
                      return (
                        <label key={tag.id} className={`flex min-h-[32px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-[13px] font-jakarta transition-colors ${on ? 'font-semibold text-navy dark:text-white' : 'text-gray-600 dark:text-gray-400 hover:text-navy dark:hover:text-white'}`}>
                          <input type="checkbox" checked={on} onChange={() => toggleTag(tag.id)} className="h-3.5 w-3.5 shrink-0 rounded accent-[var(--brand-color,#FF3131)]" />
                          <span className="min-w-0 flex-1 truncate">{tag.name}</span>
                          {(tagCounts.get(tag.id) || 0) > 0 && <span className="tabular-nums text-xs text-gray-400">{tagCounts.get(tag.id)}</span>}
                        </label>
                      );
                    })}
                    {activeTags.length > visibleTags.length || showAll ? (
                      <button type="button"
                        onClick={() => setShowAllInGroup((prev) => { const next = new Set(prev); if (next.has(group.id)) next.delete(group.id); else next.add(group.id); return next; })}
                        className="mt-0.5 px-1.5 py-1 text-xs font-semibold text-brand hover:underline font-jakarta">
                        {showAll ? 'Show less' : `Show all ${activeTags.length}`}
                      </button>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })}
        </aside>
      )}
      <div className="min-w-0">
      <div ref={listTopRef} aria-hidden />
      {/* ── GRID VIEW ── */}
      {viewMode === 'grid' && (
        <div className={`grid grid-cols-1 sm:grid-cols-2 ${sidebar ? 'xl:grid-cols-3' : 'lg:grid-cols-3'} gap-2 sm:gap-3 -mx-1 sm:mx-0`}>
          {visibleTools.map((tool, i) => {
            const isSelected = !!selectedTools.find((t) => t.slug === tool.slug);
            const toolCat = tool.parentCategorySlug || tool.categorySlug;
            const isDisabledForCompare = !isSelected && compareCategory != null && toolCat !== compareCategory;
            const iconUrl = tool.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(tool.name)}&background=random&color=fff&size=150`;
            const toolTagIds = toolTagMap[tool.id] || [];
            const toolTagNames = toolTagIds.slice(0, 2).map(tid => {
              for (const g of tagGroups) {
                const found = g.tags.find((t: any) => t.id === tid);
                if (found) return found.name;
              }
              return null;
            }).filter(Boolean);

            return (
              <IntentLink
                key={tool.slug}
                href={`/tools/${tool.slug}`}

                className={`group block rounded-lg transition-all h-full active:scale-[0.98] ${isSelected ? 'ring-2 ring-brand ring-offset-2 dark:ring-offset-gray-950' : ''}`}
              >
                <div className="relative p-4 flex flex-col gap-3 h-full bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-lg transition-colors group-hover:border-gray-300 dark:group-hover:border-gray-600">

                  {/* Save sits in the top right corner, where people look for it. Plain until saved, then tinted. */}
                  <div className="absolute right-2.5 top-2.5 z-[1] [&_.btn-icon]:h-8 [&_.btn-icon]:w-8 [&_.btn-icon]:rounded-md [&_.btn-icon:not(.btn-icon-active)]:border-transparent [&_.btn-icon:not(.btn-icon-active)]:bg-transparent">
                    <BookmarkButton type="tool" itemId={tool.slug} itemName={tool.name} variant="icon" size="md" />
                  </div>

                  {/* Logo, name and category. Room is kept on the right for the save icon. */}
                  <div className="flex items-start gap-3 pr-9">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-gray-100 dark:border-gray-700/50 bg-white dark:bg-gray-800">
                      {tool.logoUrl ? (
                        <Image src={tool.logoUrl} alt="" className="h-full w-full object-cover" width={40} height={40} unoptimized />
                      ) : (
                        <span className="font-sora text-sm font-bold text-gray-500 dark:text-gray-400"><ToolMark /></span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-sora font-bold text-sm text-navy dark:text-white group-hover:text-brand transition-colors line-clamp-1">
                        {tool.name}
                      </h2>
                      <p className="text-xs text-gray-400 font-jakarta mt-0.5 line-clamp-1">
                        {tool.parentCategory || tool.category}
                      </p>
                    </div>
                  </div>

                  {/* Tagline */}
                  <p className="text-gray-500 dark:text-gray-400 text-xs font-jakarta line-clamp-2 leading-relaxed min-h-[2.4rem]">
                    {tool.tagline}
                  </p>

                  {/* The price first, then up to two tags and the free trial. The row keeps its height when empty,
                      so the footers of cards in one grid row line up. */}
                  <div className="flex flex-wrap items-center gap-1.5 min-h-[22px]">
                  <PriceChip pricing={tool.pricing} />
                  {(toolTagNames.length > 0 || (tool.freeTrialDays && tool.freeTrialDays > 0)) && (
                    <>
                      {tool.freeTrialDays && tool.freeTrialDays > 0 && (
                        <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-jakarta">Free trial</span>
                      )}
                      {toolTagNames.map((name, idx) => (
                        <span key={idx} className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-jakarta">
                          {name}
                        </span>
                      ))}
                    </>
                  )}
                  </div>

                  {/* Footer: rating on the left; upvote and compare on the right, the same height */}
                  <div className="mt-auto pt-3 flex items-center justify-between gap-2 border-t border-gray-100 dark:border-gray-800">
                    <div className="flex items-center gap-1">
                      <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" aria-hidden />
                      <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{Number(tool.rating) > 0 ? Number(tool.rating).toFixed(1) : 'New'}</span>
                    </div>
                    <div className="flex items-center gap-1.5 [&_.btn-icon]:h-8 [&_.btn-icon]:min-w-8 [&_.btn-icon]:rounded-md">
                      <UpvoteButton toolSlug={tool.slug} size="sm" initialCount={tool.upvoteCount ?? 0} showCount />
                      <button
                        type="button"
                        onClick={(e) => toggleTool(tool, e)}
                        aria-pressed={isSelected}
                        aria-label={isSelected ? `Remove ${tool.name} from comparison` : `Add ${tool.name} to comparison`}
                        title={isDisabledForCompare ? 'You can compare tools from the same category' : undefined}
                        className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-md border text-xs font-semibold font-jakarta whitespace-nowrap transition-colors ${
                          isSelected
                            ? 'border-brand bg-brand text-white'
                            : isDisabledForCompare
                            ? 'border-gray-200 dark:border-gray-700 text-gray-300 dark:text-gray-600 cursor-not-allowed'
                            : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 dark:text-gray-400 hover:text-brand'
                        }`}
                      >
                        {isSelected ? <><Check className="w-3.5 h-3.5" aria-hidden /> Comparing</> : <><Plus className="w-3.5 h-3.5" aria-hidden /> Compare</>}
                      </button>
                    </div>
                  </div>
                </div>
              </IntentLink>
            );
          })}
        </div>
      )}

      {/* ── LIST VIEW ── */}
      {viewMode === 'list' && (
        <div className="space-y-1.5 sm:space-y-2 -mx-1 sm:mx-0">
          {visibleTools.map((tool) => {
            const isSelected = !!selectedTools.find((t) => t.slug === tool.slug);
            const toolCatList = tool.parentCategorySlug || tool.categorySlug;
            const isDisabledForCompare = !isSelected && compareCategory != null && toolCatList !== compareCategory;
            const iconUrl = tool.logoUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(tool.name)}&background=random&color=fff&size=150`;
            const listTagIds = toolTagMap[tool.id] || [];
            const listTagNames = listTagIds.slice(0, 2).map(tid => {
              for (const g of tagGroups) {
                const found = g.tags.find((t: any) => t.id === tid);
                if (found) return found.name;
              }
              return null;
            }).filter(Boolean);

            return (
              <IntentLink
                key={tool.slug}
                href={`/tools/${tool.slug}`}

                className={`group flex items-center gap-3 p-3 sm:p-3 rounded-lg transition-all bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 hover:border-brand/30 hover:shadow-sm active:scale-[0.99] ${isSelected ? 'ring-2 ring-brand' : ''}`}
              >
                {/* Logo */}
                <div className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-white dark:bg-gray-800 shrink-0 overflow-hidden border border-gray-100 dark:border-gray-700/50">
                  <Image src={iconUrl} alt={tool.name} className="w-full h-full object-cover" width={40} height={40} unoptimized />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-sora font-bold text-[14px] sm:text-sm text-navy dark:text-white group-hover:text-brand transition-colors truncate">
                      {tool.name}
                    </h2>
                    <span className="hidden sm:inline text-xs text-gray-400 font-jakarta shrink-0">{tool.category}</span>
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400 font-jakarta truncate mt-0.5">
                    {tool.tagline}
                  </p>
                  {listTagNames.length > 0 && (
                    <div className="hidden sm:flex items-center gap-1 mt-1">
                      {listTagNames.map((name, idx) => (
                        <span key={idx} className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 font-jakarta">
                          {name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Rating */}
                <div className="flex items-center gap-1 shrink-0">
                  <Star className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" aria-hidden />
                  <span className="text-xs font-bold text-gray-700 dark:text-gray-300">{Number(tool.rating) > 0 ? Number(tool.rating).toFixed(1) : 'New'}</span>
                </div>

                {/* Pricing - hidden on small mobile; the same chip as the grid cards */}
                <span className="hidden sm:inline-flex shrink-0"><PriceChip pricing={tool.pricing} /></span>

                {/* Upvote */}
                <UpvoteButton toolSlug={tool.slug} size="sm" />

                {/* Compare checkbox - hidden on mobile */}
                <button
                  type="button"
                  onClick={(e) => toggleTool(tool, e)}
                  aria-pressed={isSelected}
                  aria-label={isSelected ? `Remove ${tool.name} from comparison` : `Add ${tool.name} to comparison`}
                  className={`hidden sm:inline-flex items-center gap-1 shrink-0 h-8 px-2.5 rounded-full border text-xs font-semibold font-jakarta whitespace-nowrap transition-colors ${isSelected
                    ? 'border-brand bg-brand text-white'
                    : isDisabledForCompare
                    ? 'border-gray-200 dark:border-gray-700 text-gray-300 dark:text-gray-600 cursor-not-allowed'
                    : 'border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:border-brand/40 hover:text-brand'}`}
                  title={isDisabledForCompare ? 'You can compare tools from the same category' : undefined}
                >
                  {isSelected ? <><Check className="w-3.5 h-3.5" aria-hidden /> Comparing</> : <><Plus className="w-3.5 h-3.5" aria-hidden /> Compare</>}
                </button>
              </IntentLink>
            );
          })}
        </div>
      )}

      {/* ── Infinite Scroll / Load More ── */}
      {visibleTools.length > 0 && hasMore && (
        <>
          {!loadingFull && <ToolsInfiniteScrollTrigger onIntersect={() => setVisibleCount(prev => prev + ITEMS_PER_PAGE)} />}
          <div className="text-center pt-2 pb-4">
            <button
              onClick={() => setVisibleCount(prev => prev + ITEMS_PER_PAGE)}
              disabled={loadingFull}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 font-jakarta font-semibold text-sm hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors active:scale-95 disabled:opacity-70"
            >
              {loadingFull ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Loading all tools…</>
              ) : (
                <>Load more tools{matchingCount !== null && ` (${matchingCount - visibleCount} remaining)`}</>
              )}
            </button>
          </div>
        </>
      )}

      {/* ── Pages ── */}
      {paginate && visibleTools.length > 0 && pageCount > 1 && (
        <ToolsPagination page={page} pageCount={pageCount} hrefFor={pageHref} onGo={goToPage} />
      )}

      {/* End of list indicator */}
      {!paginate && !partial && filteredTools.length > 0 && !hasMore && visibleCount > ITEMS_PER_PAGE && (
        <div className="text-center py-6">
          <p className="text-xs text-gray-400 font-jakarta">All {filteredTools.length} tools loaded</p>
        </div>
      )}

      {/* No Results */}
      {visibleTools.length === 0 && (
        <div className="text-center py-16">
          <div className="w-16 h-16 rounded-2xl bg-gray-100 dark:bg-gray-800 flex items-center justify-center mx-auto mb-4">
            <SearchX className="w-7 h-7 text-gray-300 dark:text-gray-600" />
          </div>
          <p className="text-gray-500 dark:text-gray-400 font-jakarta text-sm font-semibold mb-1">No tools match your filters</p>
          <p className="text-gray-400 dark:text-gray-500 font-jakarta text-xs mb-4 max-w-xs mx-auto">
            {searchQuery ? `No results for "${searchQuery}". Try a different search term.` :
             selectedTagIds.length > 1 ? 'Try removing some tag filters to see more results.' :
             'Try broadening your search or removing some filters.'}
          </p>
          <button
            onClick={() => { setSearchQuery(''); setSelectedCategory(defaultCategory); setSelectedSubcategory('all'); setSelectedPricing('all'); setSelectedTagIds([]); setFreeTrialOnly(false); }}
            className="px-4 py-2 text-sm font-semibold text-brand bg-brand/5 hover:bg-brand/10 rounded-lg transition-colors"
          >
            Clear All Filters
          </button>
        </div>
      )}

      </div>
      </div>

      {/* ── Comparison Footer Bar ── */}
      {selectedTools.length > 0 && (
        <div className="fixed bottom-[calc(var(--bottom-nav-h)+1rem)] lg:bottom-6 left-1/2 -translate-x-1/2 transition-[bottom] duration-300 bg-navy text-white px-4 sm:px-6 py-3 sm:py-4 rounded-2xl sm:rounded-full shadow-2xl flex items-center gap-4 sm:gap-6 z-sticky animate-fade-in-up border border-indigo-500/30 max-w-[calc(100vw-2rem)]">
          <div className="flex -space-x-2">
            <div className="font-sora font-bold text-sm mr-4 flex items-center gap-2"><BarChart className="w-4 h-4 text-brand" /> {selectedTools.length}/3 Selected</div>
          </div>
          <button
            onClick={() => {
              router.push(compareHref(selectedTools.map(t => t.slug)));
            }}
            disabled={selectedTools.length < 2}
            className="bg-brand text-white text-sm font-bold px-4 py-2 rounded-full hover:scale-105 transition-transform disabled:opacity-50 disabled:hover:scale-100 whitespace-nowrap"
          >
            {selectedTools.length < 2 ? 'Select one more' : 'Compare Now'}
          </button>
          <button onClick={() => { setSelectedTools([]); if (categoryBeforeCompare !== null) { setSelectedCategory(categoryBeforeCompare); setSelectedSubcategory('all'); setCategoryBeforeCompare(null); } }} className="text-gray-400 hover:text-white" aria-label="Clear all">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

    </div>
  );
}

function ToolsInfiniteScrollTrigger({ onIntersect }: { onIntersect: () => void }) {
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

/** Which page numbers to show: first, last, the current one and its neighbours, with gaps marked by 0. */
function pageNumbers(page: number, pageCount: number): number[] {
  const wanted = new Set([1, pageCount, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pageCount));
  if (page <= 3) [2, 3, 4].forEach((n) => n <= pageCount && wanted.add(n));
  if (page >= pageCount - 2) [pageCount - 1, pageCount - 2, pageCount - 3].forEach((n) => n >= 1 && wanted.add(n));
  const sorted = Array.from(wanted).sort((a, b) => a - b);
  const out: number[] = [];
  sorted.forEach((n, i) => { if (i > 0 && n - sorted[i - 1] > 1) out.push(0); out.push(n); });
  return out;
}

/**
 * Numbered pages under the list. Every page is a real link (so it can be opened in a new tab, shared and read by
 * search engines); a plain click changes the page in place.
 */
function ToolsPagination({ page, pageCount, hrefFor, onGo }: {
  page: number; pageCount: number; hrefFor: (n: number) => string; onGo: (n: number) => void;
}) {
  const go = (n: number) => (e: React.MouseEvent) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onGo(n);
  };
  const cell = 'inline-flex items-center justify-center min-w-[40px] h-10 px-3 rounded-md border text-sm font-semibold font-jakarta transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand';
  const idle = 'border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700 hover:text-navy dark:hover:text-white';
  const off = 'border-gray-100 dark:border-gray-800/60 text-gray-300 dark:text-gray-600 cursor-default';
  return (
    <nav aria-label="Pages" className="mt-6 sm:mt-8 mb-2 flex items-center justify-between sm:justify-center gap-1.5">
      {page > 1 ? (
        <a href={hrefFor(page - 1)} onClick={go(page - 1)} rel="prev" className={`${cell} ${idle} gap-1`}><ChevronLeft className="w-4 h-4" aria-hidden /> Previous</a>
      ) : (
        <span aria-disabled="true" className={`${cell} ${off} gap-1`}><ChevronLeft className="w-4 h-4" aria-hidden /> Previous</span>
      )}
      {/* Phones: the position; wider screens: the numbers */}
      <span className="sm:hidden text-sm text-gray-500 dark:text-gray-400 font-jakarta">Page {page} of {pageCount}</span>
      <span className="hidden sm:flex items-center gap-1.5">
        {pageNumbers(page, pageCount).map((n, i) => n === 0 ? (
          <span key={`gap-${i}`} className="px-1 text-gray-400" aria-hidden>…</span>
        ) : n === page ? (
          <span key={n} aria-current="page" className={`${cell} border-brand bg-brand text-white`}>{n}</span>
        ) : (
          <a key={n} href={hrefFor(n)} onClick={go(n)} aria-label={`Page ${n}`} className={`${cell} ${idle}`}>{n}</a>
        ))}
      </span>
      {page < pageCount ? (
        <a href={hrefFor(page + 1)} onClick={go(page + 1)} rel="next" className={`${cell} ${idle} gap-1`}>Next <ChevronRight className="w-4 h-4" aria-hidden /></a>
      ) : (
        <span aria-disabled="true" className={`${cell} ${off} gap-1`}>Next <ChevronRight className="w-4 h-4" aria-hidden /></span>
      )}
    </nav>
  );
}
