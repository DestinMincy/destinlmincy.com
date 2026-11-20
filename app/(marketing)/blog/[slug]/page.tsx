import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import "@/app/styles/marketing-c.css";
import { getAllPosts, getPostBySlug, getPostSlugs } from "@/lib/blog";
import { site } from "@/lib/site";

import { formatPostDate, readingMinutes, shortTitle } from "../post-meta";

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  return getPostSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return {};

  return {
    title: post.title,
    description: post.description,
    openGraph: {
      title: post.title,
      description: post.description,
      url: `${site.url}/blog/${slug}`,
      type: "article",
      publishedTime: post.date,
    },
    twitter: {
      card: "summary",
      title: post.title,
      description: post.description,
    },
  };
}

/** M09 Notes article. Body is the remark-rendered Markdown from lib/blog. */
export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) {
    notFound();
  }

  // Posts are newest first: "Previous" is the next-older post.
  const posts = await getAllPosts();
  const index = posts.findIndex((p) => p.slug === post.slug);
  const older = index >= 0 ? posts[index + 1] : undefined;
  const newer = index > 0 ? posts[index - 1] : undefined;
  const sibling = older
    ? { label: "Previous", post: older }
    : newer
      ? { label: "Next", post: newer }
      : null;

  return (
    <article className="mn-art">
      <div className="mn-art__inner">
        <nav aria-label="Breadcrumb" className="mn-art__crumb">
          <ol className="crumb">
            <li>
              <Link href="/blog">Notes</Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page">{shortTitle(post.title)}</li>
          </ol>
        </nav>

        <h1 className="disp mn-art__title">{post.title}</h1>

        <div className="mn-byline">
          <div className="mn-byline__hex">
            <img src="/img/destin-headshot.jpg" alt="" width="44" height="50" />
          </div>
          <div>
            <p className="mn-byline__name">Destin L Mincy</p>
            <p className="lbl tab">
              <time dateTime={post.date}>{formatPostDate(post.date)}</time>,{" "}
              {readingMinutes(post)} min read
            </p>
          </div>
        </div>

        <div
          className="mn-prose"
          dangerouslySetInnerHTML={{ __html: post.contentHtml ?? "" }}
        />

        <div className="mn-art__foot">
          {sibling ? (
            <Link href={`/blog/${sibling.post.slug}`} className="mn-sibling">
              <span className="lbl">{sibling.label}</span>
              <span className="mn-sibling__title">{shortTitle(sibling.post.title)}</span>
            </Link>
          ) : (
            <span />
          )}
          <div className="panel mn-cta">
            <p className="mn-cta__title">Have a task like this?</p>
            <Link href="/contact" className="mn-cta__link">
              Tell me about it
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

// Satisfy Next.js for dynamic params not in generateStaticParams at runtime
export const dynamicParams = true;
