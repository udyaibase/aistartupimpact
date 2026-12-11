'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Page<T> = { items: T[]; total: number };

/**
 * A /stories or /news list loaded a page at a time from /api/article-list. The unfiltered first page comes with
 * the page itself; a filtered view fetches its first page, and "more" fetches the next one.
 * `query` is the list's filters as URL parameters ('' = unfiltered).
 */
export function usePagedArticles<T extends { slug: string }>(kind: 'stories' | 'news', initial: Page<T>, query: string, baseQuery = '') {
  const [items, setItems] = useState<T[]>(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [failed, setFailed] = useState(false);
  // Bumped by retry() after a failed first page, to run the fetch again.
  const [attempt, setAttempt] = useState(0);
  // Bumped on every filter change, so a late answer for an old filter is dropped.
  const generation = useRef(0);

  const url = useCallback((offset: number) => {
    const p = new URLSearchParams(query || baseQuery);
    p.set('kind', kind);
    p.set('offset', String(offset));
    return `/api/article-list?${p.toString()}`;
  }, [kind, query, baseQuery]);

  useEffect(() => {
    const gen = ++generation.current;
    setFailed(false);
    setLoadingMore(false);
    if (!query) {
      setItems(initial.items);
      setTotal(initial.total);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    fetch(url(0), { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: Page<T>) => {
        if (gen !== generation.current) return;
        setItems(data.items || []);
        setTotal(data.total ?? 0);
        setLoading(false);
      })
      .catch((err) => {
        if ((err as Error)?.name === 'AbortError' || gen !== generation.current) return;
        setItems([]);
        setTotal(0);
        setFailed(true);
        setLoading(false);
      });
    return () => controller.abort();
  }, [query, url, initial, attempt]);

  const hasMore = items.length < total;

  const loadMore = useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    const gen = generation.current;
    setLoadingMore(true);
    fetch(url(items.length))
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: Page<T> & { total: number | null }) => {
        if (gen !== generation.current) return;
        setItems((prev) => {
          const seen = new Set(prev.map((x) => x.slug));
          return [...prev, ...(data.items || []).filter((x) => !seen.has(x.slug))];
        });
        // An empty page means the list got shorter since the first page: stop asking.
        if (!data.items?.length) setTotal((t) => Math.min(t, items.length));
        else if (data.total != null) setTotal(data.total);
        setLoadingMore(false);
      })
      .catch(() => {
        if (gen !== generation.current) return;
        setFailed(true);
        setLoadingMore(false);
      });
  }, [loading, loadingMore, hasMore, url, items.length]);

  const retry = useCallback(() => {
    setFailed(false);
    if (!items.length && query) setAttempt((a) => a + 1);
  }, [items.length, query]);

  return { items, total, loading, loadingMore, hasMore, loadMore, failed, retry };
}
