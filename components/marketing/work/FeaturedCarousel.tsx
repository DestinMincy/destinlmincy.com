"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react";

import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import type { WorkImages } from "@/lib/work";

export type FeaturedSlide = {
  slug: string;
  title: string;
  summary: string;
  href: string;
  siteHref: string;
  siteCta: string;
  images: Pick<WorkImages, "slide" | "slidePortrait">;
};

/** How long each slide shows before the next (owner decision, 2026-11-27). */
const ADVANCE_MS = 5000;

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const list = window.matchMedia(REDUCED_MOTION_QUERY);
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/**
 * Featured work carousel (M03, M01). Full-bleed slide art, one slide visible.
 * It moves to the next project every 5 seconds (owner decision). Rotation
 * pauses while the pointer is over it or keyboard focus is inside it, stops for good
 * with the Pause button (WCAG 2.2.2), and never starts for visitors who
 * prefer reduced motion. Any manual change restarts the 5 seconds. Visitors
 * can also step with the prev/next buttons, or the project tabs (desktop)
 * with arrow keys, Home and End.
 */
export function FeaturedCarousel({ slides }: { slides: FeaturedSlide[] }) {
  const [index, setIndex] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const count = slides.length;
  const slidesId = `${id}-slides`;

  const wrap = (n: number) => (n + count) % count;

  // Rotation: on unless the visitor paused it, is pointing at or working in
  // the carousel, or prefers reduced motion. The server render never rotates.
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => true,
  );
  const canRotate = count > 1 && !reducedMotion;
  const rotating = canRotate && !paused && !hovered && !focused;

  useEffect(() => {
    if (!rotating) return;
    // Keyed on `index`, so a manual change restarts the 5 seconds. An interval,
    // not a timeout: a tick skipped in a background tab leaves `index` as it
    // was, so a timeout would never be set again.
    const timer = window.setInterval(() => {
      // A background tab does not advance; the visitor sees each slide.
      if (document.visibilityState === "visible") setIndex((i) => (i + 1) % count);
    }, ADVANCE_MS);
    return () => window.clearInterval(timer);
  }, [rotating, index, count]);

  // Keyboard focus only: a mouse click leaves focus on the clicked control,
  // which would otherwise pause rotation until the visitor clicks elsewhere.
  function onFocus(event: FocusEvent<HTMLElement>) {
    if (event.target.matches(":focus-visible")) setFocused(true);
  }

  function onBlur(event: FocusEvent<HTMLElement>) {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = wrap(index + 1);
    else if (event.key === "ArrowLeft") next = wrap(index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    event.preventDefault();
    setIndex(next);
    tabs.current[next]?.focus();
  }

  if (count === 0) return null;

  return (
    <section
      className="mw-car"
      aria-roledescription="carousel"
      aria-label="Featured work"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      {/* Announce slide changes only when the visitor makes them, not on
          every automatic turn (WAI-ARIA carousel pattern). */}
      <div id={slidesId} className="mw-car__slides" aria-live={rotating ? "off" : "polite"}>
        {slides.map((slide, i) => (
          <div
            key={slide.slug}
            id={`${id}-slide-${i}`}
            className="mw-car__slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            // Not `hidden`: the slides stay rendered so CSS can cross-fade
            // them. `inert` keeps the off-screen slides out of the tab order
            // and the accessibility tree, as `hidden` did.
            inert={i !== index}
          >
            <div className="mw-car__art" aria-hidden="true">
              <WorkPicture
                base={slide.images.slide}
                portraitBase={slide.images.slidePortrait}
                alt=""
                className="mw-car__img"
                width={2400}
                height={1000}
              />
            </div>
            <div className="mw-car__shade" aria-hidden="true" />
            <div className="mw-car__text">
              <p className="mw-car__kicker">Featured work</p>
              <h2 className="disp mw-car__title">{slide.title}</h2>
              <p className="mw-car__summary">{slide.summary}</p>
              <div className="mw-car__actions">
                <Link className="btn mw-car__cta" href={slide.href}>
                  Read the case study
                </Link>
                <a className="btn mw-car__site" href={slide.siteHref}>
                  {slide.siteCta}
                </a>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mw-car__ctrl">
        <div role="tablist" aria-label="Choose a project" className="mw-car__tabs">
          {slides.map((slide, i) => (
            <button
              key={slide.slug}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-selected={i === index}
              aria-controls={`${id}-slide-${i}`}
              tabIndex={i === index ? 0 : -1}
              className="mw-car__tab"
              onClick={() => setIndex(i)}
              onKeyDown={onTabKeyDown}
            >
              {slide.title}
            </button>
          ))}
        </div>
        <span className="mw-car__spacer" />
        {canRotate ? (
          <button
            type="button"
            className="mw-car__arrow"
            aria-label={paused ? "Play the slideshow" : "Pause the slideshow"}
            aria-pressed={paused}
            aria-controls={slidesId}
            onClick={() => setPaused((value) => !value)}
          >
            <span aria-hidden="true">{paused ? "▶" : "❚❚"}</span>
          </button>
        ) : null}
        <p className="tab mw-car__count">
          {index + 1} of {count}
        </p>
        <button
          type="button"
          className="mw-car__arrow"
          aria-label="Previous project"
          aria-controls={slidesId}
          onClick={() => setIndex(wrap(index - 1))}
        >
          <span aria-hidden="true">&lt;</span>
        </button>
        <button
          type="button"
          className="mw-car__arrow"
          aria-label="Next project"
          aria-controls={slidesId}
          onClick={() => setIndex(wrap(index + 1))}
        >
          <span aria-hidden="true">&gt;</span>
        </button>
      </div>
    </section>
  );
}
