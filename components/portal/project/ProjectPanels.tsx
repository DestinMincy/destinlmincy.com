import { MilestoneStatusBadge } from "@/components/portal/MilestoneStatusBadge";
import { formatInstantDay } from "@/lib/dates/calendar";
import type { MilestoneStatus } from "@/lib/generated/prisma/enums";
import type { PortalDeliverable, PortalMilestone } from "@/lib/portal/queries";

import { HexMark } from "./HexMark";
import { milestoneHexTone } from "./format";

/** Latest APPROVED decision on a milestone, if any. Approvals arrive newest first. */
export function latestApprovalDate(milestone: PortalMilestone): Date | null {
  return milestone.approvals.find((a) => a.action === "APPROVED")?.createdAt ?? null;
}

/** P04 milestones list: hex, title, client-facing update, status pill. */
export function MilestonesPanel({ milestones }: { milestones: PortalMilestone[] }) {
  return (
    <section className="panel panel--clip" aria-labelledby="pp-milestones-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="pp-milestones-heading">
          Milestones
        </h2>
      </div>
      <div className="panel__body">
        {milestones.length === 0 ? (
          <p className="muted">No milestones yet.</p>
        ) : (
          <ol className="pp-ms">
            {milestones.map((m) => (
              <li key={m.id} className="pp-ms__row">
                <HexMark tone={milestoneHexTone(m)} />
                <div className="pp-ms__text">
                  <p className="pp-ms__title">{m.title}</p>
                  {m.clientFacingUpdate ? (
                    <p className="pp-ms__desc">{m.clientFacingUpdate}</p>
                  ) : null}
                </div>
                <div className="pp-ms__status">
                  <MilestoneStatusBadge
                    status={m.status as MilestoneStatus}
                    approvalRequired={m.approvalRequired}
                    approvedAt={latestApprovalDate(m)}
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

const DELIVERABLE_TYPE: Record<string, { label: string; action: string }> = {
  LINK: { label: "Link", action: "Open" },
  VIDEO: { label: "Video", action: "Watch" },
  DOCUMENT: { label: "Document", action: "Download" },
  OTHER: { label: "Other", action: "Open" },
};

/** P04 deliverables table (client-visible deliverables only). */
export function DeliverablesPanel({ deliverables }: { deliverables: PortalDeliverable[] }) {
  if (deliverables.length === 0) return null;
  return (
    <section className="panel panel--clip" aria-labelledby="pp-deliverables-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="pp-deliverables-heading">
          Deliverables
        </h2>
      </div>
      <table className="tbl pp-deliv">
        <thead>
          <tr>
            <th scope="col">Deliverable</th>
            <th scope="col">Type</th>
            <th scope="col">Added</th>
            <th scope="col">
              <span className="sr-only">Link</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {deliverables.map((d) => {
            const type = DELIVERABLE_TYPE[d.type] ?? DELIVERABLE_TYPE.OTHER;
            return (
              <tr key={d.id}>
                <td data-label="Deliverable">{d.label}</td>
                <td data-label="Type">{type.label}</td>
                <td data-label="Added">
                  <span className="tab">{formatInstantDay(d.createdAt)}</span>
                </td>
                <td data-label="">
                  {d.url ? (
                    <a className="pp-deliv__open" href={d.url} target="_blank" rel="noreferrer">
                      {type.action}
                      <span className="sr-only"> {d.label}</span>
                    </a>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

/** P04 "About this project". */
export function AboutPanel({ description }: { description: string | null }) {
  if (!description) return null;
  return (
    <section className="panel panel--clip" aria-labelledby="pp-about-heading">
      <div className="panel__head">
        <h2 className="panel__title" id="pp-about-heading">
          About this project
        </h2>
      </div>
      <div className="panel__body">
        <p className="pp-about">{description}</p>
      </div>
    </section>
  );
}
