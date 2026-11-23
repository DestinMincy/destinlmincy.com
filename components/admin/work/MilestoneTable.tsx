import Link from "next/link";

import { formatShortDay } from "@/components/admin/work/format";
import { MilestoneStatusPill, PaymentGatePill } from "@/components/admin/work/pills";
import type {
  MilestoneStatus,
  PaymentGateStatus,
} from "@/lib/generated/prisma/enums";

export interface MilestoneRow {
  id: string;
  /** The milestone's stored number in its project. */
  number: number;
  title: string;
  status: MilestoneStatus;
  targetDate: Date | null;
  approvalRequired: boolean;
  paymentDependencyId: string | null;
}

export interface GateSummary {
  label: string;
  status: PaymentGateStatus;
}

/** Numbered milestone table (A10 and, with the approval column, A11). */
export function MilestoneTable({
  milestones,
  gates,
  hrefBase,
  showApproval = false,
}: {
  milestones: MilestoneRow[];
  gates: Map<string, GateSummary>;
  /** `/admin/relationships/{id}/projects/{projectId}/milestones` */
  hrefBase: string;
  showApproval?: boolean;
}) {
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th scope="col">Milestone</th>
          <th scope="col">Status</th>
          {showApproval ? (
            <th scope="col">
              <span className="aw-nowrap">Client approval</span>
            </th>
          ) : null}
          <th scope="col">Payment</th>
          <th scope="col" className="num">
            Target
          </th>
        </tr>
      </thead>
      <tbody>
        {milestones.map((milestone) => {
          const gate = milestone.paymentDependencyId
            ? gates.get(milestone.paymentDependencyId)
            : undefined;
          return (
            <tr key={milestone.id}>
              <td data-label="Milestone">
                <div className="aw-ms">
                  <span className="lbl tab aw-ms__num">{milestone.number}</span>
                  <Link className="aw-name" href={`${hrefBase}/${milestone.id}`}>
                    {milestone.title}
                  </Link>
                </div>
              </td>
              <td data-label="Status">
                <MilestoneStatusPill status={milestone.status} />
              </td>
              {showApproval ? (
                <td data-label="Client approval">
                  {milestone.approvalRequired ? "Required" : "Not required"}
                </td>
              ) : null}
              <td data-label="Payment">
                {gate ? (
                  <div className="aw-pay">
                    <span>{gate.label}</span>
                    <PaymentGatePill status={gate.status} />
                  </div>
                ) : (
                  <span className="aw-none">None</span>
                )}
              </td>
              <td data-label="Target" className="num">
                {milestone.targetDate ? (
                  <span className="tab aw-nowrap">
                    {formatShortDay(milestone.targetDate)}
                  </span>
                ) : (
                  <span className="aw-none">Not set</span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
