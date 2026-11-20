import { site } from "@/lib/site";

/**
 * Work portfolio data (M03 Work grid and carousel, M04/M05 case studies).
 * One typed list so the grid scales: add a project here and it shows up in the
 * grid, and in the carousel when it has a `featured` block.
 * Copy is from the Unit 17 boards only.
 */

/**
 * Grid filters, in board order. `empty` is the no-matches message. The board
 * gives it for Automation only; the others follow the same pattern.
 */
export const workServices = [
  { value: "ai-agents", label: "AI agents", empty: "No AI agent projects here yet." },
  {
    value: "websites",
    label: "Websites and web apps",
    empty: "No website or web app projects here yet.",
  },
  {
    value: "automation",
    label: "Automation",
    empty:
      "No automation projects here yet. Most of that work ships inside bigger builds.",
  },
  {
    value: "tool-setup",
    label: "Tool setup",
    empty:
      "No tool setup projects here yet. Most of that work ships inside bigger builds.",
  },
] as const;

export type WorkService = (typeof workServices)[number]["value"];

export function serviceLabel(service: WorkService): string {
  return workServices.find((s) => s.value === service)?.label ?? service;
}

/**
 * Image base paths under `public/`, without extension. Each exists as `.avif`
 * and `.jpg`.
 */
export type WorkImages = {
  /** Full-bleed carousel art, 2400x1000. */
  slide: string;
  /** Carousel art for phone widths, 1080x1350. */
  slidePortrait: string;
  /** Grid thumbnail and case-study lead image, 1280x720. */
  thumb: string;
};

export type WorkProject = {
  slug: string;
  title: string;
  /** Client name, or "Own product". */
  client: string;
  /** Services this project counts under; the grid filter matches on these. */
  tags: WorkService[];
  year: number;
  /** One line for the grid row. */
  summary: string;
  images: WorkImages;
  /** Case study route. */
  href: string;
  /** Live site. */
  site: { href: string; label: string };
  /** Present when the project is in the featured carousel. */
  featured?: {
    summary: string;
    /** Text of the secondary carousel button that opens the live site. */
    siteCta: string;
  };
};

function images(slug: string): WorkImages {
  return {
    slide: `/media/work/${slug}-slide`,
    slidePortrait: `/media/work/${slug}-slide-portrait`,
    thumb: `/media/work/${slug}-thumb`,
  };
}

/** Newest first. */
export const workProjects: WorkProject[] = [
  {
    slug: "copper-ink",
    title: "Copper & Ink",
    client: "The Olympia Salon",
    tags: ["websites"],
    year: 2026,
    summary: "A custom WordPress theme and online store for The Olympia Salon.",
    images: images("copper-ink"),
    href: "/work/copper-ink",
    site: { href: "https://theolympiasalon.com", label: "theolympiasalon.com" },
    featured: {
      summary:
        "A custom WordPress theme and online store for The Olympia Salon in Maryville.",
      siteCta: "Visit the site",
    },
  },
  {
    slug: "elatum",
    title: "ELATUM",
    client: "Own product",
    tags: ["ai-agents"],
    year: 2026,
    summary:
      "AI guest support for short-term rental hosts, built and run end to end.",
    images: images("elatum"),
    href: "/work/elatum",
    site: { href: site.links.elatum, label: "elatum.ai" },
    featured: {
      summary:
        "AI guest support that answers short-term rental guests and flags the hard questions for the host.",
      siteCta: "elatum.ai",
    },
  },
];

export function getWorkProject(slug: string): WorkProject {
  const project = workProjects.find((p) => p.slug === slug);
  if (!project) throw new Error(`Unknown work project: ${slug}`);
  return project;
}

/** The project after this one, wrapping around (case study "Next project"). */
export function getNextWorkProject(slug: string): WorkProject {
  const i = workProjects.findIndex((p) => p.slug === slug);
  return workProjects[(i + 1) % workProjects.length];
}

/** Featured carousel slides (M01 home and M03 work share one carousel). */
export const featuredSlides = workProjects.flatMap((project) =>
  project.featured
    ? [
        {
          slug: project.slug,
          title: project.title,
          summary: project.featured.summary,
          href: project.href,
          siteHref: project.site.href,
          siteCta: project.featured.siteCta,
          images: project.images,
        },
      ]
    : [],
);
