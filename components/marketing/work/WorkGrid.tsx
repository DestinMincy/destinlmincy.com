"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { WorkPicture } from "@/components/marketing/work/WorkPicture";
import { serviceLabel, workServices, type WorkProject, type WorkService } from "@/lib/work";

type Filter = "all" | WorkService;

/**
 * Work grid (M03). The pills filter this one list by service; they are toggle
 * buttons, not tabs. Without JavaScript the full list shows.
 */
export function WorkGrid({ projects }: { projects: WorkProject[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const allButton = useRef<HTMLButtonElement>(null);

  const shown =
    filter === "all" ? projects : projects.filter((p) => p.tags.includes(filter));
  const active = workServices.find((s) => s.value === filter);

  function clear() {
    setFilter("all");
    allButton.current?.focus();
  }

  return (
    <section className="wrap mw-grid" aria-label="All work">
      <div className="mw-filter">
        <div role="group" aria-label="Filter by type" className="filter-pills">
          <button
            ref={allButton}
            type="button"
            className="filter-pill"
            aria-pressed={filter === "all"}
            onClick={() => setFilter("all")}
          >
            All
          </button>
          {workServices.map((service) => (
            <button
              key={service.value}
              type="button"
              className="filter-pill"
              aria-pressed={filter === service.value}
              onClick={() => setFilter(service.value)}
            >
              {service.label}
            </button>
          ))}
        </div>
        <span className="mw-filter__spacer" />
        <p className="lbl" aria-live="polite">
          {shown.length} {shown.length === 1 ? "project" : "projects"}
        </p>
      </div>

      {shown.length > 0 ? (
        <ul className="ink-top mw-list">
          {shown.map((project, i) => (
            <li key={project.slug}>
              <Link href={project.href} className="mw-row">
                <WorkPicture
                  base={project.images.thumb}
                  alt=""
                  className="mw-row__thumb"
                  width={1280}
                  height={720}
                  lazy={i >= 4}
                />
                <div>
                  <h2 className="disp mw-row__title">{project.title}</h2>
                  <p className="mw-row__summary">{project.summary}</p>
                </div>
                <div className="mw-row__meta">
                  {project.tags.map((tag) => (
                    <span key={tag} className="pill pill--neutral">
                      {serviceLabel(tag)}
                    </span>
                  ))}
                  <p className="lbl">{project.client}</p>
                </div>
                <p className="lbl tab mw-row__year">{project.year}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="panel mw-empty">
          <p className="mw-empty__text">{active?.empty}</p>
          <button type="button" className="btn btn--sm btn--secondary" onClick={clear}>
            Clear filter
          </button>
        </div>
      )}
    </section>
  );
}
