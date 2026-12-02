import type { Metadata } from "next";
import Link from "next/link";

import "@/app/styles/marketing-a.css";
import { HexIcon } from "@/components/marketing/home/HexIcon";
import { QuickContact } from "@/components/marketing/home/QuickContact";
import { WhenNo } from "@/components/marketing/home/WhenNo";
import type { TopicValue } from "@/lib/site";
import { pageMetadata } from "@/lib/seo";

const services: Array<{
  id: string;
  title: string;
  fit: string;
  body: string;
  note: string;
  cta: string;
  topic: TopicValue;
  primary?: boolean;
}> = [
  {
    id: "ai-agents",
    title: "AI agents",
    fit: "For repeated work that needs judgment",
    body: "Some tasks repeat all day but still need reading, writing or a decision: reading incoming paperwork, sorting requests, drafting replies. An agent takes that load so your people can focus on the work only they can do.",
    note: "I map the task with you, build the agent on your tools and data, launch it, and tune it on real use.",
    cta: "Talk about an agent",
    topic: "ai-agent",
    primary: true,
  },
  {
    id: "websites",
    title: "Websites and web apps",
    fit: "Built around how you work",
    body: "A website that represents you and sells for you, or a web application that runs part of the business: a management system for your customers, orders, inventory or schedule.",
    note: "Production code and a written handoff at the end.",
    cta: "Scope a build",
    topic: "website",
  },
  {
    id: "automation",
    title: "Automation",
    fit: "When the rules never change",
    body: "If a task follows the same steps every time, it doesn’t need AI. I set up standard automations that move data, send the reminders and file the paperwork between the tools you already use.",
    note: "Cheaper to run than an agent, and nothing to second-guess.",
    cta: "Automate a task",
    topic: "automation",
  },
  {
    id: "tool-setup",
    title: "Tool setup",
    fit: "When the answer already exists",
    body: "Sometimes the best fix is software you can already buy. I choose the right tools for how you work, set them up, connect them to each other, and show your team how to use them.",
    note: "No custom code to maintain.",
    cta: "Sort out my tools",
    topic: "tool-setup",
  },
];

/** `yours`: a step the client takes (gold). */
const steps = [
  { title: "Call", body: "We talk through the task. I’ll say if it isn’t a fit.", yours: false },
  { title: "Proposal", body: "Which of the four, the milestones and a price, in writing.", yours: false },
  { title: "You sign", body: "Through DocuSign, from your portal.", yours: true },
  { title: "Deposit", body: "Paid by card through Stripe. Then I start building.", yours: true },
  { title: "Milestones", body: "You approve each one before I start the next.", yours: true },
  { title: "Launch", body: "You get the keys, the docs, and a care plan if you want one.", yours: false },
];

export const metadata: Metadata = pageMetadata({
  title: "Services",
  description:
    "AI agents, websites and web apps, standard automation, and tool setup for small businesses around the Smokies. Every project is priced on its own.",
  path: "/services",
});

export default function ServicesPage() {
  return (
    <>
      <div className="wrap mk-sec-pagehead">
        <h1 className="disp mk-sec-h1">I build what fits the job, even when that isn’t AI.</h1>
        <p className="mk-sec-intro">Four kinds of work. On our first call I’ll tell you which one your problem needs.</p>
      </div>

      <section className="wrap ms-list" aria-label="Services">
        <div className="ink-top">
          {services.map((service) => (
            <article key={service.id} id={service.id} className="hair ms-row" aria-labelledby={`${service.id}-title`}>
              <div>
                <h2 id={`${service.id}-title`} className="disp ms-row__title">
                  {service.title}
                </h2>
                <p className="lbl ms-row__fit">{service.fit}</p>
              </div>
              <div className="ms-row__copy">
                <p className="ms-row__body">{service.body}</p>
                <p className="lbl ms-row__note">{service.note}</p>
              </div>
              <div className="ms-row__cta">
                <Link
                  className={`btn btn--sm ${service.primary ? "btn--primary" : "btn--secondary"}`}
                  href={`/contact?topic=${service.topic}`}
                >
                  {service.cta}
                </Link>
              </div>
            </article>
          ))}
        </div>
        <div className="hair ms-price">
          <p className="ms-price__head">Every project is priced on its own.</p>
          <p className="ms-price__body">
            No two jobs are the same, so there’s no price list. You get a written quote after our first call, before
            anything is signed.
          </p>
          <p className="lbl ms-price__care">
            Need it hosted and looked after once it’s live? Monthly care plans are available for anything I build.
          </p>
        </div>
      </section>

      <section id="how-a-project-runs" className="ms-process" aria-labelledby="ms-process-title">
        <div className="wrap ms-process__inner">
          <h2 id="ms-process-title" className="disp ms-process__title">
            How a project runs
          </h2>
          <ol className="ms-track">
            {steps.map((step, i) => (
              <li key={step.title} className="ms-step">
                <div className="ms-step__mark">
                  <HexIcon tone={step.yours ? "gold" : "open"} />
                  {i < steps.length - 1 ? <span className="ms-step__line" aria-hidden="true" /> : null}
                </div>
                <p className="ms-step__title">{step.title}</p>
                <p className="ms-step__body">{step.body}</p>
              </li>
            ))}
          </ol>
          <p className="lbl ms-process__note">Gold marks your steps. Everything else is mine.</p>
        </div>
      </section>

      <WhenNo />
      <QuickContact />
    </>
  );
}
