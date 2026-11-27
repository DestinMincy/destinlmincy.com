"use client";

import { useState, useSyncExternalStore } from "react";

import { THEME_CHANGE_EVENT, type Theme } from "@/lib/theme";

const PORTRAIT_QUERY = "(max-width: 767px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Resolved theme from `<html data-theme>`, kept live by the theme event and the attribute itself. */
function subscribeTheme(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    observer.disconnect();
  };
}

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "dark" ? "dark" : "light";
}

function mediaStore(query: string) {
  return {
    subscribe(onChange: () => void) {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    read: () => window.matchMedia(query).matches,
  };
}

const portrait = mediaStore(PORTRAIT_QUERY);
const reducedMotion = mediaStore(REDUCED_MOTION_QUERY);

/**
 * Hero file set for a theme and orientation. Dark uses the dusk render; until
 * `hero-dusk-*.{webm,mp4}` exist the video fails to load and the dusk poster stays.
 */
function heroFiles(theme: Theme, orientation: "landscape" | "portrait") {
  const base = `/media/hero/hero-${theme === "dark" ? "dusk-" : ""}${orientation}`;
  return { webm: `${base}.webm`, mp4: `${base}.mp4`, poster: `${base}-poster.jpg` };
}

/**
 * Decorative hero video (M01). The poster is painted by CSS from the resolved
 * theme (`.mh-hero__media` in marketing-a.css), so the server render and first
 * paint are correct with no hydration mismatch. After hydration, unless the
 * visitor prefers reduced motion, a muted video is laid over it. It plays once
 * and holds on its final frame (no loop, by design). It is remounted (sources
 * reloaded, so it plays again) whenever the theme or orientation changes.
 */
export function HeroVideo() {
  // Server and hydration snapshots: light, landscape, no video.
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const isPortrait = useSyncExternalStore(portrait.subscribe, portrait.read, () => false);
  const isReduced = useSyncExternalStore(reducedMotion.subscribe, reducedMotion.read, () => true);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const orientation = isPortrait ? "portrait" : "landscape";
  const key = `${theme}-${orientation}`;
  const files = heroFiles(theme, orientation);
  const showVideo = !isReduced && failedKey !== key;

  return (
    <div className="mh-hero__media" aria-hidden="true">
      {showVideo ? (
        <video
          key={key}
          className="mh-hero__video"
          autoPlay
          muted
          playsInline
          preload="metadata"
          poster={files.poster}
          aria-hidden="true"
          tabIndex={-1}
          ref={(video) => {
            if (!video) return;
            video.muted = true;
            video.play().catch(() => {
              // Autoplay refused: the poster stays, which is the intended fallback.
            });
          }}
        >
          <source src={files.webm} type='video/webm; codecs="av01.0.08M.08"' />
          <source src={files.mp4} type="video/mp4" onError={() => setFailedKey(key)} />
        </video>
      ) : null}
    </div>
  );
}
