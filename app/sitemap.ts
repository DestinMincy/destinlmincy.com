import type { MetadataRoute } from "next";

import { getAllPosts } from "@/lib/blog";
import { site } from "@/lib/site";

/** Built per request so scheduled notes are listed once they go live. */
export const dynamic = "force-dynamic";

type Frequency = MetadataRoute.Sitemap[number]["changeFrequency"];

/** Static pages: path, change frequency, priority. No lastModified: nothing records it. */
const PAGES: [path: string, changeFrequency: Frequency, priority: number][] = [
  ["", "weekly", 1],
  ["/about", "monthly", 0.8],
  ["/services", "monthly", 0.8],
  ["/work", "monthly", 0.7],
  ["/work/copper-ink", "monthly", 0.6],
  ["/work/elatum", "monthly", 0.6],
  ["/contact", "yearly", 0.6],
  ["/blog", "weekly", 0.8],
  ["/terms", "yearly", 0.3],
  ["/privacy", "yearly", 0.3],
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const posts = await getAllPosts();
  return [
    ...PAGES.map(([path, changeFrequency, priority]) => ({
      url: `${site.url}${path}`,
      changeFrequency,
      priority,
    })),
    ...posts.map((post) => ({
      url: `${site.url}/blog/${post.slug}`,
      lastModified: post.publishedAt,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
