"use client";

import type { FormEvent } from "react";

import type { ClientRelationshipLifecycle } from "@/lib/generated/prisma/enums";
import { LIFECYCLE_LABELS, LIFECYCLE_VALUES } from "@/lib/relationships/types";

/**
 * A02 filter bar. A plain GET form (works without JS: Enter in the name field
 * submits); the select and checkbox submit on change when JS is available.
 */
export function RelationshipFilters({
  q,
  lifecycle,
  needs,
  showing,
}: {
  q: string;
  lifecycle: ClientRelationshipLifecycle | null;
  needs: boolean;
  showing: string;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    const target = event.target as HTMLElement;
    if (target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && target.type === "checkbox")) {
      event.currentTarget.requestSubmit();
    }
  }

  return (
    <form className="ar-filters" action="/admin/relationships" method="get" onChange={submit} role="search">
      <input
        type="search"
        name="q"
        aria-label="Filter relationships"
        placeholder="Filter by name"
        className="input ar-filters__q"
        defaultValue={q}
      />
      <select name="lifecycle" aria-label="Lifecycle" className="select ar-filters__lc" defaultValue={lifecycle ?? ""}>
        <option value="">All lifecycles</option>
        {LIFECYCLE_VALUES.map((value) => (
          <option key={value} value={value}>
            {LIFECYCLE_LABELS[value]}
          </option>
        ))}
      </select>
      <label className="check ar-filters__check">
        <input type="checkbox" name="needs" value="1" defaultChecked={needs} />
        Needs action only
      </label>
      <span className="ar-filters__spacer" />
      <p className="lbl">{showing}</p>
    </form>
  );
}
