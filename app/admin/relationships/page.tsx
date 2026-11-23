import type { Metadata } from "next";
import Link from "next/link";

import { RelationshipFilters } from "@/app/admin/relationships/RelationshipFilters";
import { LifecyclePill } from "@/components/admin/RelationshipHeader";
import { shortDate } from "@/lib/admin/format";
import { deriveSteps, openBalance, stepShort } from "@/lib/admin/steps";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import type { ClientRelationshipLifecycle } from "@/lib/generated/prisma/enums";
import { listClientRelationships } from "@/lib/relationships/queries";
import { LIFECYCLE_VALUES } from "@/lib/relationships/types";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "Relationships",
};

const PAGE_SIZE = 8;

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function pageHref(params: { q: string; lifecycle: string | null; needs: boolean }, page: number) {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.lifecycle) search.set("lifecycle", params.lifecycle);
  if (params.needs) search.set("needs", "1");
  if (page > 1) search.set("page", String(page));
  const qs = search.toString();
  return qs ? `/admin/relationships?${qs}` : "/admin/relationships";
}

export default async function RelationshipsPage({
  searchParams,
}: { searchParams?: Promise<SearchParams> } = {}) {
  await requireAdminForPage();

  const params = (await searchParams) ?? {};
  const q = one(params.q).slice(0, 100);
  const rawLifecycle = one(params.lifecycle);
  const lifecycle = LIFECYCLE_VALUES.includes(rawLifecycle as ClientRelationshipLifecycle)
    ? (rawLifecycle as ClientRelationshipLifecycle)
    : null;
  const needs = one(params.needs) === "1";

  const now = new Date();
  const all = await listClientRelationships();
  // Archived relationships only show when that lifecycle is picked.
  const visible = all.filter((r) => r.lifecycle !== "ARCHIVED");

  const rows = all
    .filter((r) => (lifecycle ? r.lifecycle === lifecycle : r.lifecycle !== "ARCHIVED"))
    .filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()))
    .map((r) => {
      const next = deriveSteps(r, now)[0] ?? null;
      return { r, next, balance: openBalance(r) };
    })
    .filter((row) => !needs || row.next?.on === "you");

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const requested = Number.parseInt(one(params.page), 10);
  const page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), pages) : 1;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filterState = { q, lifecycle, needs };

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Relationships</h1>
          <p className="ad-page-sub">
            {visible.length === 1 ? "1 client or lead" : `${visible.length} clients and leads`}
          </p>
        </div>
        <div className="ad-head__actions">
          <Link className="btn btn--sm btn--primary" href="/admin/relationships/new">
            New relationship
          </Link>
        </div>
      </div>

      <div className="panel panel--clip">
        <RelationshipFilters
          q={q}
          lifecycle={lifecycle}
          needs={needs}
          showing={`Showing ${pageRows.length} of ${rows.length}`}
        />
        {pageRows.length === 0 ? (
          <p className="ad-empty">
            {all.length === 0 ? "No relationships yet." : "No relationships match these filters."}
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Client</th>
                <th scope="col">Lifecycle</th>
                <th scope="col">Next step</th>
                <th scope="col">On</th>
                <th scope="col" className="num">
                  Open balance
                </th>
                <th scope="col" className="num">
                  Last activity
                </th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(({ r, next, balance }) => (
                <tr key={r.id}>
                  <td data-label="Client">
                    <Link className="ar-name" href={`/admin/relationships/${r.id}`}>
                      {r.name}
                    </Link>
                  </td>
                  <td data-label="Lifecycle">
                    <LifecyclePill lifecycle={r.lifecycle} />
                  </td>
                  <td data-label="Next step">{next ? stepShort(next) : "None"}</td>
                  <td data-label="On">
                    {next ? next.on === "you" ? <strong>You</strong> : "Client" : "None"}
                  </td>
                  <td data-label="Open balance" className="num">
                    {balance ?? "None"}
                  </td>
                  <td data-label="Last activity" className="num">
                    <span className="tab">{shortDate(r.updatedAt)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="ar-pager">
          <p className="lbl">
            Page {page} of {pages}
          </p>
          <div className="ar-pager__btns">
            {page > 1 ? (
              <Link className="btn btn--sm btn--secondary" href={pageHref(filterState, page - 1)}>
                Previous
              </Link>
            ) : (
              <span className="btn btn--sm btn--secondary" aria-disabled="true">
                Previous
              </span>
            )}
            {page < pages ? (
              <Link className="btn btn--sm btn--secondary" href={pageHref(filterState, page + 1)}>
                Next
              </Link>
            ) : (
              <span className="btn btn--sm btn--secondary" aria-disabled="true">
                Next
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
