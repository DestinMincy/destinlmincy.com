import type { Metadata } from "next";

import { appUrl, site } from "@/lib/site";

/**
 * Search and share metadata for the public pages, and the schema.org data
 * that tells search engines and AI answer engines who the business is.
 *
 * The share image itself is app/opengraph-image.jpg (rendered by
 * scripts/og-image.cjs). Next only adds its tags to routes that inherit the
 * root openGraph, so pageMetadata names it again for every page. Its relative
 * URL resolves against metadataBase, this deployment's origin (app/layout.tsx).
 */

/** Absolute URL on the production site. Canonicals and structured data always
 * name production, also on staging (which is noindex). */
function absolute(path: string): string {
  return `${site.url}${path === "/" ? "" : path}`;
}

/** The share image: the hero's last frame with the hero headline. */
const shareImage = {
  url: "/opengraph-image.jpg",
  width: 2400,
  height: 1260,
  type: "image/jpeg",
  alt: `${site.name}: Hand me the task you keep doing.`,
};

type PageMetadataInput = {
  /** Page title; the root template adds " | Destin L Mincy". Omit for the home page. */
  title?: string;
  description: string;
  /** Path of this page, for its canonical URL and og:url. */
  path: string;
  /** For a Notes article: when it was published. */
  publishedTime?: string;
};

/**
 * Title, description, canonical URL and matching share tags for one page.
 * Next merges metadata shallowly, so a page without its own `openGraph`
 * would share the home page's title, description and URL: every public page
 * goes through here.
 */
export function pageMetadata({ title, description, path, publishedTime }: PageMetadataInput): Metadata {
  const shareTitle = title ? `${title} | ${site.name}` : site.title;
  // The canonical always names production. og:url names this deployment:
  // Facebook re-scrapes og:url, so on staging a production og:url would show
  // production's card instead of this one.
  const url = appUrl(path === "/" ? "" : path);
  return {
    ...(title ? { title } : {}),
    description,
    alternates: { canonical: absolute(path) },
    openGraph: publishedTime
      ? {
          type: "article",
          title: shareTitle,
          description,
          url,
          siteName: site.name,
          locale: "en_US",
          images: [shareImage],
          publishedTime,
          authors: [absolute("/about")],
        }
      : {
          type: "website",
          title: shareTitle,
          description,
          url,
          siteName: site.name,
          locale: "en_US",
          images: [shareImage],
        },
    twitter: {
      card: "summary_large_image",
      title: shareTitle,
      description,
      creator: "@dlmincy",
      images: [{ url: shareImage.url, alt: shareImage.alt }],
    },
  };
}

// ── Structured data (schema.org JSON-LD) ──────────────────────────────────

const BUSINESS_ID = `${site.url}/#business`;
const PERSON_ID = `${site.url}/#destin`;
const WEBSITE_ID = `${site.url}/#website`;

const sameAs = [site.links.github, site.links.linkedin, site.links.x];

const services = [
  { name: "AI agents", path: "/services#ai-agents" },
  { name: "Websites and web apps", path: "/services#websites" },
  { name: "Automation", path: "/services#automation" },
  { name: "Tool setup", path: "/services#tool-setup" },
];

/**
 * The business, its owner and the website as one graph (home page). Facts
 * only from the site's own copy: Maryville, Tennessee, small businesses
 * around the Smokies, the four services.
 */
export function businessGraph() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfessionalService",
        "@id": BUSINESS_ID,
        name: site.company,
        alternateName: site.name,
        url: absolute("/"),
        description: site.description,
        email: site.email,
        logo: absolute("/img/brand/dlm-logo--hex.png"),
        image: absolute("/opengraph-image.jpg"),
        founder: { "@id": PERSON_ID },
        address: {
          "@type": "PostalAddress",
          addressLocality: "Maryville",
          addressRegion: "TN",
          addressCountry: "US",
        },
        areaServed: [
          { "@type": "City", name: "Maryville, Tennessee" },
          { "@type": "Place", name: "The Great Smoky Mountains region of East Tennessee" },
        ],
        knowsAbout: services.map((service) => service.name),
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Services",
          itemListElement: services.map((service) => ({
            "@type": "Offer",
            itemOffered: { "@type": "Service", name: service.name, url: absolute(service.path) },
          })),
        },
        sameAs,
      },
      {
        "@type": "Person",
        "@id": PERSON_ID,
        name: site.name,
        url: absolute("/about"),
        image: absolute("/img/destin-headshot.jpg"),
        jobTitle: "Software developer",
        worksFor: { "@id": BUSINESS_ID },
        homeLocation: { "@type": "City", name: "Maryville, Tennessee" },
        sameAs,
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        name: site.name,
        url: absolute("/"),
        inLanguage: "en-US",
        publisher: { "@id": BUSINESS_ID },
      },
    ],
  };
}

/** A Notes article, credited to Destin and published by the business. */
export function articleData(post: { slug: string; title: string; description: string; publishedAt: Date }) {
  const url = absolute(`/blog/${post.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    url,
    mainEntityOfPage: url,
    datePublished: post.publishedAt.toISOString(),
    inLanguage: "en-US",
    image: absolute("/opengraph-image.jpg"),
    author: { "@type": "Person", "@id": PERSON_ID, name: site.name, url: absolute("/about") },
    publisher: { "@type": "ProfessionalService", "@id": BUSINESS_ID, name: site.company },
    isPartOf: { "@id": WEBSITE_ID },
  };
}
