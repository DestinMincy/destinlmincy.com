import type { Metadata } from "next";

import "@/app/styles/marketing-b.css";
import { FeaturedCarousel } from "@/components/marketing/work/FeaturedCarousel";
import { WorkGrid } from "@/components/marketing/work/WorkGrid";
import { featuredSlides, workProjects } from "@/lib/work";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Work",
  description: "Client builds and my own products, newest first.",
  path: "/work",
});

/** M03 Work: featured carousel, then the filterable list of every project. */
export default function WorkPage() {
  return (
    <>
      <div className="wrap mw-head">
        <h1 className="disp mw-head__title">Work</h1>
        <p className="mw-head__lede">Client builds and my own products, newest first.</p>
      </div>
      <FeaturedCarousel slides={featuredSlides} />
      <WorkGrid projects={workProjects} />
    </>
  );
}
