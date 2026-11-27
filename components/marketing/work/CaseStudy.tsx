import Link from "next/link";
import type { ReactNode } from "react";

import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import { serviceLabel, type WorkProject } from "@/lib/work";

/** Shared building blocks for the case-study pages (M04, M05). */

export function CaseHero({ project, lede }: { project: WorkProject; lede: string }) {
  return (
    <div className="wrap cs-hero">
      <nav aria-label="Breadcrumb">
        <ol className="crumb cs-crumb">
          <li>
            <Link href="/work">Work</Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <span aria-current="page">{project.title}</span>
          </li>
        </ol>
      </nav>
      <div className="cs-hero__grid">
        <div>
          <h1 className="disp cs-hero__title">{project.title}</h1>
          <p className="cs-hero__lede">{lede}</p>
        </div>
        <dl className="cs-facts">
          <div>
            <dt className="lbl">Client</dt>
            <dd>{project.client}</dd>
          </div>
          <div>
            <dt className="lbl">Service</dt>
            <dd>{project.tags.map(serviceLabel).join(", ")}</dd>
          </div>
          <div>
            <dt className="lbl">Year</dt>
            <dd className="tab">{project.year}</dd>
          </div>
          <div>
            <dt className="lbl">Live site</dt>
            <dd>
              <a href={project.site.href}>{project.site.label}</a>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

export function CaseLeadImage({ project }: { project: WorkProject }) {
  return (
    <div className="wrap cs-lead">
      <WorkPicture
        base={project.images.thumb}
        alt={`${project.title} featured image`}
        className="cs-lead__img"
        width={1280}
        height={720}
      />
    </div>
  );
}

/** Heading on the left, content on the right. */
export function CaseSplit({
  title,
  children,
  sunken = false,
}: {
  title: string;
  children: ReactNode;
  sunken?: boolean;
}) {
  if (sunken) {
    return (
      <section className="cs-sunken">
        <div className="wrap cs-split">
          <h2 className="disp cs-h2">{title}</h2>
          <div>{children}</div>
        </div>
      </section>
    );
  }
  return (
    <section className="wrap cs-split cs-section">
      <h2 className="disp cs-h2">{title}</h2>
      <div>{children}</div>
    </section>
  );
}

export function CaseProse({ children }: { children: ReactNode }) {
  return <div className="cs-prose">{children}</div>;
}

export function CaseBuilt({ items }: { items: { title: string; body: string }[] }) {
  return (
    <section className="wrap cs-section">
      <h2 className="disp cs-h2 cs-built__head">What I built</h2>
      <ul className="ink-top cs-built">
        {items.map((item) => (
          <li key={item.title} className="cs-built__item">
            <h3 className="disp cs-built__title">{item.title}</h3>
            <p className="cs-built__body">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A metric or quote that does not exist yet. Stays visibly a placeholder. */
export function CaseResultPlaceholder({ children }: { children: ReactNode }) {
  return <p className="cs-result">{children}</p>;
}

export function CaseStack({ items }: { items: string[] }) {
  return (
    <CaseSplit title="Built with">
      <ul className="cs-stack">
        {items.map((item) => (
          <li key={item} className="pill pill--outline cs-stack__pill">
            {item}
          </li>
        ))}
      </ul>
    </CaseSplit>
  );
}

export function CaseNext({ project }: { project: WorkProject }) {
  return (
    <Link href={project.href} className="cs-next">
      <div className="wrap cs-next__inner">
        <div>
          <p className="cs-next__kicker">Next project</p>
          <p className="disp cs-next__title">{project.title}</p>
        </div>
        <span className="btn cs-next__btn">Read the case study</span>
      </div>
    </Link>
  );
}
