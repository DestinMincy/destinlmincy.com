import type { Metadata } from "next";
import Link from "next/link";

import { TEMPLATE_STATUS_PILL } from "@/components/admin/contracts/format";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { listContractTemplatesWithUsage } from "@/lib/contracts/queries";
import { formatInstantDay } from "@/lib/dates/calendar";

import "@/app/styles/admin-c.css";

export const metadata: Metadata = {
  title: "Contract templates",
};

const BASE = "/admin/contracts/templates";

function clients(count: number): string {
  if (count === 0) return "None";
  return `${count} ${count === 1 ? "client" : "clients"}`;
}

/** A28: the global template library, shared by every client. */
export default async function ContractTemplatesPage() {
  await requireAdminForPage();

  const templates = await listContractTemplatesWithUsage();

  return (
    <div className="ad-page">
      <header className="ac-list-head">
        <div className="ad-head">
          <div>
            <h1 className="disp ad-page-title">Contracts</h1>
            <p className="ad-page-sub">Templates are shared by every client</p>
          </div>
          <div className="ac-head-actions">
            <Link className="btn btn--sm btn--primary" href={`${BASE}/new`}>
              New template
            </Link>
          </div>
        </div>
        <nav aria-label="Contracts" className="tabs">
          <Link href="/admin/contracts">Contracts</Link>
          <Link href={BASE} aria-current="page">
            Templates
          </Link>
        </nav>
      </header>

      <section className="panel panel--clip" aria-label="Templates">
        {templates.length === 0 ? (
          <p className="ad-empty">
            No contract templates yet. Create one to start building your
            contract library.
          </p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Template</th>
                <th scope="col">Status</th>
                <th scope="col">Current version</th>
                <th scope="col">Used by</th>
                <th scope="col">Updated</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {templates.map((template) => {
                const status = TEMPLATE_STATUS_PILL[template.status];
                const latest = template.versions[0];
                const href = `${BASE}/${template.id}`;
                return (
                  <tr key={template.id}>
                    <td data-label="Template">
                      <Link className="ac-strong" href={href}>
                        {template.name}
                      </Link>
                    </td>
                    <td data-label="Status">
                      <span className={`pill ${status.pill}`}>{status.label}</span>
                    </td>
                    <td data-label="Current version">
                      {latest ? (
                        `v${latest.versionNumber}${latest.publishedAt ? "" : " draft"}`
                      ) : (
                        <span className="ac-none">None</span>
                      )}
                    </td>
                    <td data-label="Used by">{clients(template.clientCount)}</td>
                    <td data-label="Updated">
                      <span className="tab">{formatInstantDay(template.updatedAt)}</span>
                    </td>
                    <td data-label="">
                      {/* Only a DRAFT template has an editable version; a
                          published one starts a new draft from its page. */}
                      <Link
                        className="btn btn--sm btn--quiet"
                        href={template.status === "DRAFT" ? `${href}/edit` : href}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
