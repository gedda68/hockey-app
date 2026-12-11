"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type { HomeGallerySlide } from "@/lib/data/homeGallery";
import { videoEmbedUrl } from "@/lib/gallery/tiles";
import { usePrefersReducedMotion } from "@/lib/a11y/usePrefersReducedMotion";

export type GallerySlide = HomeGallerySlide;

type Props = {
  slides: GallerySlide[];
  /** ms between auto-advancing the main image */
  autoAdvanceMs?: number;
};

function slideAltText(slide: GallerySlide, index: number, total: number): string {
  if (slide.title) return `${slide.title} — gallery image ${index + 1} of ${total}`;
  return `Home gallery image ${index + 1} of ${total}`;
}

export default function HomeHeroGallery({
  slides,
  autoAdvanceMs = 6000,
}: Props) {
  const [active, setActive] = useState(0);
  const [itemIdx, setItemIdx] = useState(0);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const regionRef = useRef<HTMLDivElement>(null);
  const reduceMotion = usePrefersReducedMotion();

  const n = slides.length;
  const safeIndex = n ? ((active % n) + n) % n : 0;
  const current = slides[safeIndex];
  const itemCount = current?.items?.length ?? 0;
  const itemSafe = itemCount ? ((itemIdx % itemCount) + itemCount) % itemCount : 0;
  const playingVideo = current?.items?.[itemSafe]?.type === "video";
  const stepItem = (d: number) => setItemIdx((i) => (((i + d) % itemCount) + itemCount) % itemCount);

  const scrollThumbIntoView = useCallback(
    (index: number) => {
      // Move only the thumbnail strip sideways. (scrollIntoView would also scroll the whole page back up to the
      // gallery every time the slideshow advances, which yanked visitors away from the bottom of the page.)
      const el = thumbRefs.current[index];
      const strip = el?.parentElement;
      if (!el || !strip || strip.scrollWidth <= strip.clientWidth) return;
      strip.scrollTo({
        left: el.offsetLeft - (strip.clientWidth - el.offsetWidth) / 2,
        behavior: reduceMotion ? "auto" : "smooth",
      });
    },
    [reduceMotion],
  );

  useEffect(() => {
    scrollThumbIntoView(safeIndex);
  }, [safeIndex, scrollThumbIntoView]);

  useEffect(() => {
    // Don't slide away from a movie someone may be watching, or from a tile with several photos they are paging through.
    if (n <= 1 || autoAdvanceMs <= 0 || reduceMotion || playingVideo || itemCount > 1) return;
    const t = window.setInterval(() => {
      setActive((i) => (i + 1) % n);
      setItemIdx(0);
    }, autoAdvanceMs);
    return () => window.clearInterval(t);
  }, [n, autoAdvanceMs, reduceMotion, playingVideo, itemCount]);

  const select = (index: number) => {
    setActive(index);
    setItemIdx(0);
    scrollThumbIntoView(index);
  };

  useEffect(() => {
    const el = regionRef.current;
    if (!el || n <= 1) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (itemCount > 1) stepItem(1);
        else { setActive((i) => (i + 1) % n); setItemIdx(0); }
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (itemCount > 1) stepItem(-1);
        else { setActive((i) => (i - 1 + n) % n); setItemIdx(0); }
      } else if (e.key === "Home") {
        e.preventDefault();
        setActive(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActive(n - 1);
      }
    };

    el.addEventListener("keydown", onKeyDown);
    return () => el.removeEventListener("keydown", onKeyDown);
  }, [n, itemCount]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!n || !current) return null;

  const mainTransitionClass = reduceMotion
    ? "transition-none"
    : "transition-opacity duration-700 ease-out";

  return (
    <div className="space-y-3 sm:space-y-4">
      {current.items?.length ? (
        <div className="flex flex-wrap items-baseline gap-x-3 px-1" aria-live="polite">
          <h3 className="text-lg sm:text-xl font-black uppercase tracking-tight text-white">{current.title}</h3>
          {current.subtitle && <p className="text-xs font-bold uppercase tracking-widest text-white/70">{current.subtitle}</p>}
        </div>
      ) : null}
      <div
        ref={regionRef}
        tabIndex={0}
        className="relative min-h-[280px] sm:min-h-[360px] md:min-h-[440px] lg:min-h-[460px] rounded-3xl overflow-hidden shadow-xl border border-slate-200/80 outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2"
        role="region"
        aria-roledescription="carousel"
        aria-label="Photo gallery. Use left and right arrow keys to change slides."
      >
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className={`absolute inset-0 ${mainTransitionClass} ${
              i === safeIndex ? "opacity-100 z-[1]" : "opacity-0 z-0 pointer-events-none"
            }`}
            aria-hidden={i !== safeIndex}
          >
            {slide.items?.length && i === safeIndex && slide.items[itemSafe].type === "video" ? (
              <iframe
                src={videoEmbedUrl(slide.items[itemSafe].url) ?? undefined}
                title={slide.items[itemSafe].caption || slide.title || "Video"}
                className="absolute inset-0 h-full w-full bg-black"
                allow="fullscreen; picture-in-picture; encrypted-media"
                allowFullScreen
                loading="lazy"
              />
            ) : slide.imageUrl ? (
              <Image
                key={slide.items?.length && i === safeIndex ? slide.items[itemSafe].id : "cover"}
                src={slide.items?.length && i === safeIndex && slide.items[itemSafe].type === "image" ? slide.items[itemSafe].url : slide.imageUrl}
                alt={slide.items?.[i === safeIndex ? itemSafe : 0]?.caption || slideAltText(slide, i, n)}
                fill
                className="object-cover"
                sizes="(max-width: 1024px) 100vw, min(896px, 75vw)"
                priority={i === 0}
                fetchPriority={i === 0 ? "high" : "low"}
              />
            ) : (
              <>
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${slide.gradient}`}
                  aria-hidden
                />
                <div className="absolute inset-0 bg-black/10" aria-hidden />
                <div className="relative h-full min-h-[280px] sm:min-h-[360px] md:min-h-[440px] lg:min-h-[460px] flex flex-col justify-end p-6 md:p-10">
                  <p className="text-[10px] md:text-xs font-black uppercase tracking-[0.2em] text-white/90 mb-2">
                    {slide.subtitle ?? "From the grounds"}
                  </p>
                  <h3 className="text-2xl md:text-4xl font-black uppercase text-white tracking-tight drop-shadow-lg max-w-2xl">
                    {slide.title}
                  </h3>
                </div>
              </>
            )}
          </div>
        ))}
        {itemCount > 1 && (
          <>
            <button
              type="button"
              onClick={() => stepItem(-1)}
              aria-label="Previous photo"
              className="absolute left-3 top-1/2 z-[2] -translate-y-1/2 rounded-full bg-black/50 p-2 text-white backdrop-blur hover:bg-black/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
            </button>
            <button
              type="button"
              onClick={() => stepItem(1)}
              aria-label="Next photo"
              className="absolute right-3 top-1/2 z-[2] -translate-y-1/2 rounded-full bg-black/50 p-2 text-white backdrop-blur hover:bg-black/70 focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M9 5l7 7-7 7" /></svg>
            </button>
            <p className="absolute bottom-3 right-3 z-[2] rounded-full bg-black/50 px-2.5 py-0.5 text-xs font-bold text-white" aria-live="polite">
              {itemSafe + 1} / {itemCount}
            </p>
          </>
        )}
      </div>

      <div className="relative mx-auto w-full max-w-3xl px-1 py-1.5 sm:px-1.5">
        <div
          className="grid w-full gap-1.5 sm:gap-2"
          style={{
            gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
          }}
        >
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              ref={(el) => {
                thumbRefs.current[i] = el;
              }}
              onClick={() => select(i)}
              className={`relative w-full aspect-[16/10] min-w-0 rounded-lg sm:rounded-xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-yellow-400 focus-visible:ring-offset-2 ${
                reduceMotion ? "" : "transition-all duration-300"
              } ${
                i === safeIndex
                  ? "ring-2 ring-yellow-400 ring-offset-1 sm:ring-offset-2 shadow-lg z-10"
                  : "ring-1 ring-slate-200 opacity-90 hover:opacity-100 hover:ring-slate-300"
              }`}
              aria-label={
                slide.imageUrl
                  ? `${slideAltText(slide, i, n)} — thumbnail`
                  : `Show ${slide.title ?? "slide"}`
              }
              aria-selected={i === safeIndex}
            >
              {slide.imageUrl ? (
                <>
                  <Image
                    src={slide.imageUrl}
                    alt=""
                    fill
                    className="object-cover"
                    sizes="(max-width: 640px) 14vw, 120px"
                    fetchPriority="low"
                  />
                  {slide.title && slide.items?.length ? (
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-1 pb-0.5 pt-4 text-left text-[7px] sm:text-[9px] font-black uppercase leading-tight text-white line-clamp-2" aria-hidden>
                      {slide.title}
                    </span>
                  ) : null}
                </>
              ) : (
                <>
                  <div
                    className={`absolute inset-0 bg-gradient-to-br ${slide.gradient}`}
                    aria-hidden
                  />
                  <div className="absolute inset-0 flex items-end p-0.5 sm:p-1 md:p-2 bg-black/15">
                    <span className="text-[6px] sm:text-[8px] md:text-[9px] font-black uppercase text-white leading-tight text-left line-clamp-2 drop-shadow">
                      {slide.title}
                    </span>
                  </div>
                </>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
