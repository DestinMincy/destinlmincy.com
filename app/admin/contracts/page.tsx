import type { Metadata } from "next";
import Link from "next/link";

import { ReminderButton } from "@/components/admin/ReminderButton";
import { contractStatusPill } from "@/components/admin/contracts/format";
import { listAllContracts } from "@/lib/admin/lists";
import { WAIT_LATE_AFTER_DAYS, elapsedDays, formatDays } from "@/lib/admin/steps";
import { requireAdminForPage } from "@/lib/auth/require-admin";
import { reminderCoolingDown, reminderLine } from "@/lib/reminders";

import "@/app/styles/admin-d.css";

export const metadata: Metadata = {
  title: "Contracts",
};

/** A25: every contract across every client. Templates live on their own tab (A28). */
export default async function AllContractsPage() {
  await requireAdminForPage();

  const now = new Date();
  const contracts = await listAllContracts();

  return (
    <div className="ad-page">
      <header className="al-list-head">
        <div className="ad-head">
          <div>
            <h1 className="disp ad-page-title">Contracts</h1>
            <p className="ad-page-sub">Across every client</p>
          </div>
        </div>
        <nav aria-label="Contracts" className="tabs">
          <Link href="/admin/contracts" aria-current="page">
            Contracts
          </Link>
          <Link href="/admin/contracts/templates">Templates</Link>
        </nav>
      </header>

      <section className="panel panel--clip" aria-label="Contracts">
        {contracts.length === 0 ? (
          <p className="ad-empty">No contracts yet.</p>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">Contract</th>
                <th scope="col">Client</th>
                <th scope="col">Status</th>
                <th scope="col">Waiting</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {contracts.map((contract) => {
                const base = `/admin/relationships/${contract.relationship.id}/contracts`;
                const status = contractStatusPill(contract.status, contract.hasGeneratedPdf);
                const days = contract.waitingSince ? elapsedDays(contract.waitingSince, now) : null;
                const resent = contract.waitingSince
                  ? reminderLine("Resent", contract, now)
                  : null;
                const pdf = contract.hasSignedPdf ? "signed" : contract.hasGeneratedPdf ? "generated" : null;
                return (
                  <tr key={contract.id}>
                    <td data-label="Contract">
                      <Link className="al-name" href={base}>
                        {contract.title}
                      </Link>
                    </td>
                    <td data-label="Client">{contract.relationship.name}</td>
                    <td data-label="Status">
                      <span className={`pill ${status.pill}`}>{status.label}</span>
                    </td>
                    <td data-label="Waiting">
                      {days === null ? (
                        "None"
                      ) : (
                        <span className="al-wait">
                          <span className={`tab${days > WAIT_LATE_AFTER_DAYS ? " al-late" : ""}`}>
                            {formatDays(days)}
                          </span>
                          {resent ? <span className="lbl">{resent}</span> : null}
                        </span>
                      )}
                    </td>
                    <td data-label="">
                      {contract.status === "SENT_FOR_SIGNING" ? (
                        <ReminderButton
                          kind="contract"
                          clientRelationshipId={contract.relationship.id}
                          itemId={contract.id}
                          label="Resend"
                          resentRecently={reminderCoolingDown(contract.lastReminderAt, now)}
                          className="al-resend"
                        />
                      ) : pdf ? (
                        <a href={`/api/contracts/${contract.id}/download?doc=${pdf}`}>PDF</a>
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
