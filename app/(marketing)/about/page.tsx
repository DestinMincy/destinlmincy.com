import type { Metadata } from "next";
import Image from "next/image";

import "@/app/styles/marketing-a.css";
import { QuickContact } from "@/components/marketing/home/QuickContact";
import { pageMetadata } from "@/lib/seo";

const workingRules = [
  "You talk to the person building the thing.",
  "Progress stays visible in your portal while the work is active.",
  "Plain language over theater.",
  "Bad fits get called early.",
];

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "Destin L Mincy builds websites, web apps, automations and AI agents for small businesses in Maryville, Tennessee and the Smokies.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <>
      <section className="wrap ma-intro" aria-labelledby="ma-title">
        <div className="mk-sec-hexframe mk-sec-hexframe--lg">
          <Image src="/img/destin-headshot.jpg" alt="Destin L Mincy" width={680} height={772} priority />
        </div>
        <div className="ma-copy">
          <h1 id="ma-title" className="disp mk-sec-h1">
            I’m Destin. I build software in Maryville.
          </h1>
          <p className="mk-sec-p">
            The agency is me. When you email, I answer. When something breaks, I’m the one who fixes it. I’ve been
            writing code for almost 20 years, and I’ve built websites for local businesses that still call me first.
          </p>
          <p className="mk-sec-p">
            Lately my time goes to two things: ELATUM, a product of my own, and client work like Copper &amp; Ink, the
            new site and store for The Olympia Salon in Maryville, TN. Both come from the same goal: bring more value
            to the businesses here in the Smokies.
          </p>
          <ul className="ink-top ma-rules">
            {workingRules.map((rule) => (
              <li key={rule} className="hair">
                {rule}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <QuickContact />
    </>
  );
}
