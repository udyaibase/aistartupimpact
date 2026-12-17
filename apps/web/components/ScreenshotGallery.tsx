'use client';

import { useState, useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn } from 'lucide-react';

interface ScreenshotGalleryProps {
  screenshots: string[];
  toolName: string;
  className?: string;
}

/**
 * A tool's screenshots as one picture: the first screenshot, which opens a full-screen viewer when pressed. With
 * more than one, a small "1 of 4" mark says so and the viewer steps through them (arrows, dots, or the arrow keys;
 * Escape closes). There is no separate Screenshots section on the page: this picture is the way in.
 */
export default function ScreenshotGallery({ screenshots, toolName, className = '' }: ScreenshotGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const openLightbox = (index: number) => {
    setLightboxIndex(index);
    document.body.style.overflow = 'hidden';
  };

  const closeLightbox = () => {
    setLightboxIndex(null);
    document.body.style.overflow = '';
  };

  const goTo = useCallback((dir: 'prev' | 'next') => {
    if (lightboxIndex === null) return;
    if (dir === 'prev') {
      setLightboxIndex(lightboxIndex <= 0 ? screenshots.length - 1 : lightboxIndex - 1);
    } else {
      setLightboxIndex(lightboxIndex >= screenshots.length - 1 ? 0 : lightboxIndex + 1);
    }
  }, [lightboxIndex, screenshots.length]);

  useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') goTo('prev');
      if (e.key === 'ArrowRight') goTo('next');
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [lightboxIndex, goTo]);

  // Leaving the page with the viewer open must not leave the page unable to scroll.
  useEffect(() => () => { document.body.style.overflow = ''; }, []);

  if (!screenshots?.length) return null;
  const many = screenshots.length > 1;

  return (
    <>
      <button
        type="button"
        onClick={() => openLightbox(0)}
        aria-label={many ? `See ${toolName} screenshots (${screenshots.length})` : `See the ${toolName} screenshot larger`}
        className={`group relative block aspect-[16/10] w-full overflow-hidden rounded-md border border-gray-200 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 hover:border-gray-400 dark:hover:border-gray-500 transition-colors ${className}`}
      >
        {/* Plain img: screenshots can sit on any host */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={screenshots[0]} alt={`${toolName} screenshot`} loading="eager" fetchPriority="high" decoding="async" className="absolute inset-0 h-full w-full object-cover object-top" />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-1 text-[11px] font-medium text-white font-jakarta">
          <ZoomIn className="h-3 w-3" aria-hidden /> {many ? `1 of ${screenshots.length}` : 'View'}
        </span>
      </button>

      {/* Lightbox Modal */}
      {lightboxIndex !== null && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-sm"
          onClick={closeLightbox}
        >
          {/* Close button */}
          <button
            onClick={closeLightbox}
            className="absolute top-4 right-4 z-10 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label="Close"
          >
            <X className="w-6 h-6" />
          </button>

          {/* Counter */}
          <div className="absolute top-4 left-4 z-10 text-white/70 text-sm font-medium">
            {lightboxIndex + 1} / {screenshots.length}
          </div>

          {/* Previous button */}
          {screenshots.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); goTo('prev'); }}
              className="absolute left-2 sm:left-4 z-10 p-2 sm:p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Previous screenshot"
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}

          {/* Image */}
          <div
            className="max-w-[95vw] max-h-[90vh] sm:max-w-[90vw] sm:max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={screenshots[lightboxIndex]}
              alt={`${toolName} screenshot ${lightboxIndex + 1}`}
              className="max-w-full max-h-[90vh] sm:max-h-[85vh] object-contain rounded-lg shadow-2xl"
            />
          </div>

          {/* Next button */}
          {screenshots.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); goTo('next'); }}
              className="absolute right-2 sm:right-4 z-10 p-2 sm:p-3 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors"
              aria-label="Next screenshot"
            >
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>
          )}

          {/* Dots */}
          {screenshots.length > 1 && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2">
              {screenshots.map((_, index) => (
                <button
                  key={index}
                  onClick={(e) => { e.stopPropagation(); setLightboxIndex(index); }}
                  className={`rounded-full transition-all ${
                    index === lightboxIndex
                      ? 'w-8 h-2 bg-white'
                      : 'w-2 h-2 bg-white/40 hover:bg-white/60'
                  }`}
                  aria-label={`View screenshot ${index + 1}`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
