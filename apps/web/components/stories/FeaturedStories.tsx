'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Byline, FounderBadge, type StoryCardData } from '@/components/stories/StoryCard';
import StoryCover from '@/components/stories/StoryCover';
import { isFounderWritten, storyTopic } from '@/components/stories/storyMeta';

interface Story extends StoryCardData { isFeatured?: boolean | null }

const SLIDE_MS = 5000;

/**
 * The featured stories at the top of the stories page: up to three in one place, one shown at a time. It moves
 * to the next by itself every few seconds, and can be swiped or moved with the dots. It stops moving while the
 * reader's pointer or keyboard focus is on it, while the tab is hidden, and for readers who ask for less motion.
 */
export default function FeaturedStories({ stories }: { stories: Story[] }) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const many = stories.length > 1;

  const go = useCallback((i: number) => {
    const el = track.current;
    if (!el) return;
    const next = (i + stories.length) % stories.length;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: still ? 'auto' : 'smooth' });
  }, [stories.length]);

  // The dot follows whatever is on screen, whether it got there by swipe, dot or timer.
  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  };

  useEffect(() => {
    if (!many || paused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => { if (!document.hidden) go(index + 1); }, SLIDE_MS);
    return () => clearInterval(t);
  }, [many, paused, index, go]);

  if (stories.length === 0) return null;

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured stories"
      className="mt-6"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
    >
      <div
        ref={track}
        onScroll={onScroll}
        className="flex snap-x snap-mandatory overflow-x-auto scrollbar-hide rounded-[16px] border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900"
      >
        {stories.map((s, i) => (
          <Link
            key={s.slug}
            href={`/stories/${s.slug}`}
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${stories.length}: ${s.title}`}
            className="group grid w-full shrink-0 snap-start sm:grid-cols-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
          >
            <StoryCover src={s.coverImage || s.thumbnailImage} title={s.title} topic={storyTopic(s)}
              logo={s.startupLogo} name={s.startupName || s.author?.name} priority={i === 0}
              sizes="(max-width: 640px) 100vw, 480px" className="aspect-[16/9] sm:aspect-auto sm:min-h-[260px] sm:col-span-3" />
            <div className="flex flex-col p-4 sm:col-span-2 sm:p-5">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-brand font-jakarta">{s.isFeatured ? 'Featured' : 'Latest'}</span>
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-400 font-jakarta">{storyTopic(s)}</span>
                {isFounderWritten(s) && <FounderBadge />}
              </div>
              <h2 className="font-sora text-xl font-extrabold leading-tight text-gray-900 dark:text-white sm:text-2xl group-hover:text-brand transition-colors line-clamp-3">
                {s.title}
              </h2>
              {s.excerpt && <p className="mt-2 text-[15px] leading-relaxed text-gray-600 dark:text-gray-400 font-jakarta line-clamp-3">{s.excerpt}</p>}
              <div className="mt-auto pt-4"><Byline story={s} size="md" /></div>
            </div>
          </Link>
        ))}
      </div>

      {many && (
        <div className="mt-2 flex items-center justify-center">
          {stories.map((s, i) => (
            <button
              key={s.slug}
              type="button"
              onClick={() => go(i)}
              aria-label={`Show featured story ${i + 1} of ${stories.length}`}
              aria-current={i === index ? 'true' : undefined}
              className="flex h-8 w-8 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand rounded-full"
            >
              <span className={`h-2 rounded-full transition-all ${i === index ? 'w-6 bg-brand' : 'w-2 bg-gray-300 dark:bg-gray-700'}`} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
