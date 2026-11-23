import type { Metadata } from "next";
import Link from "next/link";

import { LifecyclePill } from "@/components/admin/RelationshipHeader";
import { SEARCH_MAX_LENGTH, searchAdmin } from "@/lib/admin/search";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import type { ContractStatus } from "@/lib/generated/prisma/enums";
import { PAYMENT_GATE_STATUS_LABELS } from "@/lib/payment-gates/types";

import "@/app/styles/admin-a.css";

export const metadata: Metadata = {
  title: "Search",
};

const CONTRACT_STATUS_LABELS: Record<ContractStatus, string> = {
  DRAFT: "Draft",
  GENERATED: "Generated",
  SENT_FOR_SIGNING: "Out for signature",
  CLIENT_SIGNED: "Client signed",
  COMPLETE: "Signed",
  VOIDED: "Voided",
};

export default async function AdminSearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminForPage();

  const raw = (await searchParams).q;
  const q = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const results = await searchAdmin(q);
  const total = results ? results.relationships.length + results.contracts.length + results.gates.length : 0;

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Search</h1>
          {results ? (
            <p className="ad-page-sub">
              {total === 1 ? "1 result" : `${total} results`} for “{results.query}”
            </p>
          ) : null}
        </div>
      </div>

      <form className="as-form" action="/admin/search" method="get" role="search">
        <div className="field">
          <label htmlFor="as-q">Client, contract or invoice</label>
          <input
            id="as-q"
            className="input"
            type="search"
            name="q"
            maxLength={SEARCH_MAX_LENGTH}
            defaultValue={q}
            placeholder="Name, email, template or Stripe ID"
          />
        </div>
        <button type="submit" className="btn btn--sm btn--primary">
          Search
        </button>
      </form>

      {results && total === 0 ? <p className="ad-page-sub">Nothing matches that search.</p> : null}

      {results && total > 0 ? (
        <div className="as-results">
          {results.relationships.length > 0 ? (
            <section className="panel panel--clip" aria-labelledby="as-rel">
              <div className="panel__head">
                <h2 className="panel__title" id="as-rel">
                  Relationships
                </h2>
              </div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Client</th>
                    <th scope="col">Lifecycle</th>
                    <th scope="col">Legal name</th>
                    <th scope="col">Contact email</th>
                  </tr>
                </thead>
                <tbody>
                  {results.relationships.map((r) => (
                    <tr key={r.id}>
                      <td data-label="Client">
                        <Link className="as-link" href={`/admin/relationships/${r.id}`}>
                          {r.name}
                        </Link>
                      </td>
                      <td data-label="Lifecycle">
                        <LifecyclePill lifecycle={r.lifecycle} />
                      </td>
                      <td data-label="Legal name">{r.legalName || "None"}</td>
                      <td data-label="Contact email">{r.primaryContactEmail || "None"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          {results.contracts.length > 0 ? (
            <section className="panel panel--clip" aria-labelledby="as-con">
              <div className="panel__head">
                <h2 className="panel__title" id="as-con">
                  Contracts
                </h2>
              </div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Contract</th>
                    <th scope="col">Client</th>
                    <th scope="col">Status</th>
                    <th scope="col">Signer</th>
                  </tr>
                </thead>
                <tbody>
                  {results.contracts.map((c) => (
                    <tr key={c.id}>
                      <td data-label="Contract">
                        <Link className="as-link" href={`/admin/relationships/${c.relationshipId}/contracts`}>
                          {c.template ?? "Contract"}
                        </Link>
                      </td>
                      <td data-label="Client">{c.relationshipName}</td>
                      <td data-label="Status">{CONTRACT_STATUS_LABELS[c.status]}</td>
                      <td data-label="Signer">{c.signerEmail || "None"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}

          {results.gates.length > 0 ? (
            <section className="panel panel--clip" aria-labelledby="as-pay">
              <div className="panel__head">
                <h2 className="panel__title" id="as-pay">
                  Payments
                </h2>
              </div>
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Payment</th>
                    <th scope="col">Client</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {results.gates.map((g) => (
                    <tr key={g.id}>
                      <td data-label="Payment">
                        <Link className="as-link" href={`/admin/relationships/${g.relationshipId}/payment-gates`}>
                          {g.label}
                        </Link>
                      </td>
                      <td data-label="Client">{g.relationshipName}</td>
                      <td data-label="Status">{PAYMENT_GATE_STATUS_LABELS[g.status]}</td>
                      <td data-label="Amount" className="num">
                        {g.amount ?? "None"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
