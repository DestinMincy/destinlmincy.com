import Link from "next/link";
import type { ReactNode } from "react";

import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import { site } from "@/lib/site";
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

/** "Tell me what you keep doing by hand." Posts to the same Formspree form as /contact. */
export function CaseTaskForm() {
  return (
    <section className="wrap cs-cta" aria-labelledby="cs-cta-title">
      <div className="cs-cta__copy">
        <h2 id="cs-cta-title" className="disp cs-cta__title">
          Tell me what you keep doing by hand.
        </h2>
        <p className="cs-cta__lede">
          A few sentences is plenty. I read every message myself and reply within two
          business days.
        </p>
      </div>
      <form
        className="cs-form"
        action={`https://formspree.io/f/${site.formspreeFormId}`}
        method="POST"
      >
        <div className="cs-form__row">
          <div className="field">
            <label htmlFor="cs-name">Name</label>
            <input
              id="cs-name"
              className="input"
              name="name"
              type="text"
              autoComplete="name"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="cs-email">Email</label>
            <input
              id="cs-email"
              className="input"
              name="email"
              type="email"
              autoComplete="email"
              required
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="cs-task">The task</label>
          <textarea id="cs-task" className="textarea" name="message" rows={4} required />
        </div>
        <div className="cs-hp" aria-hidden="true">
          <label htmlFor="cs-gotcha">Leave this blank</label>
          <input id="cs-gotcha" name="_gotcha" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <button className="btn btn--primary cs-form__submit" type="submit">
          Send it to Destin
        </button>
      </form>
    </section>
  );
}
