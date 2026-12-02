import type { Metadata } from "next";
import Link from "next/link";

import { JsonLd } from "@/components/JsonLd";
import { Icon } from "@/components/ui/Icon";
import { businessGraph, pageMetadata } from "@/lib/seo";
import { site } from "@/lib/site";

import "@/app/styles/marketing-a.css";
import { HeroVideo } from "@/components/marketing/HeroVideo";
import "@/app/styles/marketing-b.css";
import { FeaturedCarousel } from "@/components/marketing/work/FeaturedCarousel";
import { featuredSlides } from "@/lib/work";
import { HexIcon } from "@/components/marketing/home/HexIcon";
import { QuickContact } from "@/components/marketing/home/QuickContact";
import { WhenNo } from "@/components/marketing/home/WhenNo";

const chores = [
  {
    chore: "Reading every order form, quote request or invoice that comes in",
    build: "An AI agent that reads each one, pulls out the details, files them, and flags the ones that don’t add up.",
    service: { href: "/services#ai-agents", label: "AI agents" },
  },
  {
    chore: "Running the business out of a spreadsheet",
    build: "A web app built around your data: customers, orders, inventory, schedules.",
    service: { href: "/services#websites", label: "Websites and web apps" },
  },
  {
    chore: "Copying the same details from one system to another",
    build: "A standard automation that moves it for you. No AI needed, so none used.",
    service: { href: "/services#automation", label: "Automation" },
  },
  {
    chore: "Five subscriptions that don’t talk to each other",
    build: "The right existing tools, set up and connected, with your team shown how to use them.",
    service: { href: "/services#tool-setup", label: "Tool setup" },
  },
];

const portalRows = [
  { item: "Service agreement", detail: "Signed Oct 3", status: "Signed by both", tone: "ok" },
  { item: "Deposit", detail: "$3,600.00", status: "Paid", tone: "ok" },
  { item: "Milestone 2", detail: "$2,400.00", status: "Invoice sent", tone: "gold" },
] as const;

export const metadata: Metadata = pageMetadata({ description: site.description, path: "/" });

export default function HomePage() {
  return (
    <>
      <JsonLd data={businessGraph()} />
      <section className="mh-hero" aria-labelledby="mh-hero-title">
        <HeroVideo />
        <div className="wrap mh-hero__body">
          <h1 id="mh-hero-title" className="disp mh-hero__title">
            Hand me the task you keep doing.
          </h1>
          <p className="mh-hero__sub">
            I build AI agents, websites and automations for small businesses around the Smokies.
          </p>
          <div className="mh-hero__actions">
            <Link className="btn btn--primary" href="/contact">
              Tell me the task
            </Link>
            <Link className="btn btn--secondary" href="/work">
              See the work
            </Link>
          </div>
        </div>
      </section>

      <section className="wrap mh-chores" aria-labelledby="mh-chores-title">
        <div className="mh-chores__intro">
          <h2 id="mh-chores-title" className="disp mk-sec-h2">
            Most projects start as a chore someone is sick of.
          </h2>
          <p className="mk-sec-p">Each one points to a different kind of fix. Part of my job is telling you which.</p>
        </div>
        <div className="ink-top">
          <div className="mh-chores__row mh-chores__head" aria-hidden="true">
            <p className="lbl">The chore</p>
            <p className="lbl">What I’d build</p>
            <p className="lbl">Service</p>
          </div>
          <ul>
            {chores.map((row) => (
              <li key={row.service.href} className="hair mh-chores__row">
                <p className="disp mh-chores__chore">{row.chore}</p>
                <p className="mh-chores__build">{row.build}</p>
                <Link className="tag mh-chores__service" href={row.service.href}>
                  {row.service.label}
                  <Icon name="arrow" size={14} />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <FeaturedCarousel slides={featuredSlides} />

      <section className="wrap mh-portal" aria-labelledby="mh-portal-title">
        <div className="mh-portal__copy">
          <h2 id="mh-portal-title" className="disp mk-sec-h2">
            You won’t have to ask where things stand.
          </h2>
          <p className="mk-sec-p">
            Every client gets a portal. You sign the contract there, pay invoices there, and approve each milestone
            before I start the next one.
          </p>
          <Link className="btn btn--secondary mh-portal__link" href="/services#how-a-project-runs">
            How a project runs
            <Icon name="arrow" size={16} />
          </Link>
        </div>
        <figure className="panel mh-portal__demo" aria-label="Example of the client portal">
          <div className="mh-portal__bar">
            <span className="mh-portal__who">Example client</span>
            <span className="lbl">Client portal</span>
          </div>
          <div className="mh-portal__body">
            <div className="mh-portal__review">
              <HexIcon tone="gold" width={16} height={18} />
              <p className="mh-portal__task">Review “Order dashboard”</p>
              <span className="mh-portal__spacer" />
              <span className="mh-portal__actions" aria-hidden="true">
                <span className="btn btn--sm btn--primary">Approve</span>
                <span className="btn btn--sm btn--secondary">Request changes</span>
              </span>
            </div>
            <div className="hair mh-portal__rows">
              {portalRows.map((row) => (
                <div key={row.item} className="mh-portal__row">
                  <p>{row.item}</p>
                  <p className="lbl tab">{row.detail}</p>
                  <span className={`pill ${row.tone === "ok" ? "pill--ok" : "pill--gold"}`}>{row.status}</span>
                </div>
              ))}
            </div>
          </div>
        </figure>
      </section>

      <WhenNo sunken />
      <QuickContact />
    </>
  );
}
