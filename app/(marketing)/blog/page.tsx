import type { Metadata } from "next";
import Link from "next/link";

import "@/app/styles/marketing-c.css";
import { getAllPosts } from "@/lib/blog";
import { site } from "@/lib/site";

import { formatPostDate, readingMinutes } from "./post-meta";

export const metadata: Metadata = {
  title: "Notes",
  description: `Writing from ${site.name} on AI agents, software, and building for small business.`,
  openGraph: {
    title: `Notes | ${site.name}`,
    description: `Writing from ${site.name} on AI agents, software, and building for small business.`,
    url: `${site.url}/blog`,
  },
  alternates: {
    types: { "application/rss+xml": "/blog/feed.xml" },
  },
};

/** Rendered on every request so scheduled notes appear on time (no cron). */
export const dynamic = "force-dynamic";

/** M08 Notes. Published notes from the database, newest first. */
export default async function BlogIndexPage() {
  const posts = await getAllPosts();

  return (
    <>
      <div className="wrap mn-hero">
        <div className="mn-hero__row">
          <div>
            <h1 className="disp mn-hero__title">Notes</h1>
            <p className="mn-hero__lede">
              What I’m learning while building agents and software for small businesses.
            </p>
          </div>
          <a className="mn-hero__rss" href="/blog/feed.xml">
            RSS feed
          </a>
        </div>
      </div>

      <section className="wrap mn-list-sec" aria-label="All notes">
        {posts.length === 0 ? (
          <p className="mn-list mn-empty">No posts yet. Check back soon.</p>
        ) : (
          <ol className="mn-list">
            {posts.map((post) => (
              <li key={post.slug}>
                <Link href={`/blog/${post.slug}`} className="mn-row">
                  <time className="lbl tab" dateTime={post.date}>
                    {formatPostDate(post.date)}
                  </time>
                  <div>
                    <h2 className="disp mn-row__title">{post.title}</h2>
                    <p className="mn-row__desc">{post.description}</p>
                  </div>
                  <p className="lbl mn-row__time">{readingMinutes(post)} min read</p>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
