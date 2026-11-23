import type { ReactNode } from "react";

import { ResendContractButton } from "@/components/admin/ResendContractButton";
import { stepResentRecently } from "@/lib/admin/steps";
import type { ClientStep } from "@/lib/admin/steps";

type GateStep = Extract<ClientStep, { kind: "gate-unpaid" }>;
type MilestoneStep = Extract<ClientStep, { kind: "milestone-review" }>;

/**
 * Reminder buttons for the item types that have no sending path yet. Payment
 * gates are pasted Stripe links and milestone review has no client email
 * until notifications land (Unit 17 R9), so in R6 neither renders: Today and
 * A04 show the wait and the reminder state only. R9 passes these to add the
 * "Send reminder" and "Nudge" buttons; `stepResentRecently` gives the 24-hour
 * disabled "Resent" state, which the server action must enforce as well.
 */
export interface ReminderButtonSlots {
  renderGateReminder?: (step: GateStep, resentRecently: boolean) => ReactNode;
  renderMilestoneNudge?: (step: MilestoneStep, resentRecently: boolean) => ReactNode;
}

interface WaitActionProps {
  step: ClientStep;
  now: Date;
  reminderButtons?: ReminderButtonSlots;
  /** Layout class for the Resend form (from the page's CSS file). */
  className?: string;
}

/** The action cell of a "waiting on the client" row (A01, A04). */
export function WaitAction({ step, now, reminderButtons = {}, className }: WaitActionProps) {
  const resentRecently = stepResentRecently(step, now);
  switch (step.kind) {
    case "contract-signing":
      return (
        <ResendContractButton
          clientRelationshipId={step.relationshipId}
          contractId={step.contractId}
          resentRecently={resentRecently}
          className={className}
        />
      );
    case "gate-unpaid":
      return reminderButtons.renderGateReminder?.(step, resentRecently) ?? null;
    case "milestone-review":
      return reminderButtons.renderMilestoneNudge?.(step, resentRecently) ?? null;
  }
}
