import type { Metadata } from "next";

// marketing-a.css carries the QuickContact section (mk-sec-ask).
import "@/app/styles/marketing-a.css";
import "@/app/styles/marketing-b.css";
import { QuickContact } from "@/components/marketing/home/QuickContact";
import {
  CaseBuilt,
  CaseHero,
  CaseLeadImage,
  CaseNext,
  CaseProse,
  CaseSplit,
  CaseStack,
} from "@/components/marketing/work/CaseStudy";
import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import { getNextWorkProject, getWorkProject } from "@/lib/work";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Copper & Ink",
  description:
    "A custom WordPress theme and online store for The Olympia Salon, a hair and nail salon in Maryville, Tennessee.",
  path: "/work/copper-ink",
});

/** M04 case study: Copper & Ink for The Olympia Salon. */
export default function CopperInkPage() {
  const project = getWorkProject("copper-ink");
  const next = getNextWorkProject("copper-ink");

  return (
    <>
      <CaseHero
        project={project}
        lede="A custom WordPress theme and online store for The Olympia Salon, a hair and nail salon in Maryville, Tennessee."
      />
      <CaseLeadImage project={project} />

      <CaseSplit title="The problem">
        <CaseProse>
          <p>
            The salon had an old site and had never sold anything online. They wanted two
            things: a new, modern site that looks like the salon today, and their first
            online store, so customers can buy the All-Nutrient hair care the team already
            uses in the chair, with pickup at the salon or delivery.
          </p>
        </CaseProse>
      </CaseSplit>

      <CaseBuilt
        items={[
          {
            title: "A theme built for one salon",
            body: "Every page, colour, font and line of copy built around this business: services with real pricing, a gallery, and an about and contact page.",
          },
          {
            title: "Their first online store",
            body: "A WooCommerce shop with its own landing page and shopping by hair concern. Guests can check out for delivery; customers with an account can also choose pickup at the salon.",
          },
          {
            title: "Marcel, the chat assistant",
            body: "Answers the common questions out of the box, and can be connected to an AI model for open-ended ones.",
          },
          {
            title: "The real catalog, loaded",
            body: "A companion importer plugin that bulk-loads the salon’s All-Nutrient retail catalog into WooCommerce.",
          },
        ]}
      />

      <CaseSplit title="Why this kind of fix" sunken>
        <CaseProse>
          <p>
            This was a website job, not an AI one. WordPress and WooCommerce already solve
            product pages, carts and checkout, so I built on them instead of writing a
            custom store the salon would have to maintain forever.
          </p>
          <p>
            The custom work went where it mattered: a theme that looks like this salon, and
            a shop built around the products they already sell in the chair.
          </p>
        </CaseProse>
      </CaseSplit>

      {/* Real captures of theolympiasalon.com above the fold: 1440x900 and
          390x844 viewports, matching the frames' aspect ratios. */}
      <section className="wrap cs-shots" aria-label="Screenshots">
        <WorkPicture
          base="/media/work/copper-ink-home-desktop"
          alt="The Olympia Salon home page on desktop"
          className="cs-shots__desk"
          width={1920}
          height={1200}
        />
        <WorkPicture
          base="/media/work/copper-ink-home-phone"
          alt="The Olympia Salon home page on a phone"
          className="cs-shots__phone"
          width={780}
          height={1688}
        />
      </section>

      {/* "What changed" is left out until there are real results (owner
          decision 2026-11-27; see context/progress-tracker.md). */}

      <CaseStack
        items={[
          "WordPress block theme",
          "WooCommerce",
          "PHP",
          "JavaScript",
          "Docker",
          "Playwright",
        ]}
      />

      <CaseNext project={next} />
      <QuickContact />
    </>
  );
}
