"use client";

import Link from "next/link";
import { useId, useRef, useState, type KeyboardEvent } from "react";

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

/**
 * Featured work carousel (M03, M01). Full-bleed slide art, one slide visible.
 * Changes slide only when asked: prev/next buttons, or the project tabs
 * (desktop) with arrow keys, Home and End. No autoplay.
 */
export function FeaturedCarousel({
  slides,
  label = "Featured work",
  initialIndex = 0,
}: {
  slides: FeaturedSlide[];
  label?: string;
  initialIndex?: number;
}) {
  const [index, setIndex] = useState(initialIndex);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const count = slides.length;
  const slidesId = `${id}-slides`;

  const wrap = (n: number) => (n + count) % count;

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
    <section className="mw-car" aria-roledescription="carousel" aria-label={label}>
      <div id={slidesId} className="mw-car__slides" aria-live="polite">
        {slides.map((slide, i) => (
          <div
            key={slide.slug}
            id={`${id}-slide-${i}`}
            className="mw-car__slide"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${count}`}
            hidden={i !== index}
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
