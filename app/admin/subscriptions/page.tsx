import type { Metadata } from "next";
import Link from "next/link";

import {
  SERVICE_TYPE_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  SUBSCRIPTION_STATUS_PILL,
  shortDate,
} from "@/components/admin/contracts/format";
import { listAllSubscriptions } from "@/lib/admin/lists";
import { requireAdminForPage } from "@/lib/auth/require-admin";

import "@/app/styles/admin-d.css";

export const metadata: Metadata = {
  title: "Subscriptions",
};

/** A27: every hosting and maintenance subscription across every client. */
export default async function AllSubscriptionsPage() {
  await requireAdminForPage();

  const subscriptions = await listAllSubscriptions();

  return (
    <div className="ad-page">
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">Subscriptions</h1>
          <p className="ad-page-sub">Across every client</p>
        </div>
      </div>

      <section className="panel panel--clip" aria-label="Subscriptions">
        {subscriptions.length === 0 ? (
          <p className="ad-empty">No subscriptions yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Client</th>
                <th scope="col">Status</th>
                <th scope="col">Period ends</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {subscriptions.map((sub) => {
                const email = sub.relationship.primaryContactEmail;
                return (
                  <tr key={sub.id}>
                    <td data-label="Service">
                      <Link
                        className="al-name"
                        href={`/admin/relationships/${sub.relationship.id}/subscriptions/${sub.id}/edit`}
                      >
                        {SERVICE_TYPE_LABEL[sub.serviceType] ?? sub.serviceType}
                      </Link>
                    </td>
                    <td data-label="Client">{sub.relationship.name}</td>
                    <td data-label="Status">
                      <span className={`pill ${SUBSCRIPTION_STATUS_PILL[sub.status]}`}>
                        {SUBSCRIPTION_STATUS_LABEL[sub.status]}
                      </span>
                    </td>
                    <td data-label="Period ends">
                      {sub.currentPeriodEndsAt ? (
                        <span className="tab">{shortDate.format(sub.currentPeriodEndsAt)}</span>
                      ) : (
                        <span className="al-none">Not set</span>
                      )}
                    </td>
                    <td data-label="">
                      {sub.status === "PAST_DUE" && email ? (
                        <a className="btn btn--sm btn--secondary" href={`mailto:${email}`}>
                          Email client
                        </a>
                      ) : null}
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
