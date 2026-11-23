import { ReminderButton } from "@/components/admin/ReminderButton";
import { ResendContractButton } from "@/components/admin/ResendContractButton";
import { stepResentRecently } from "@/lib/admin/steps";
import type { ClientStep } from "@/lib/admin/steps";

interface WaitActionProps {
  step: ClientStep;
  now: Date;
  /** Layout class for the Resend form (from the page's CSS file). */
  className?: string;
}

/**
 * The action cell of a "waiting on the client" row (A01, A04): contract
 * Resend (DocuSign), payment "Send reminder" and milestone "Nudge" (email,
 * Unit 17 R9). Each reads as a disabled "Resent" for 24 hours after a
 * reminder; the server actions enforce the same window.
 */
export function WaitAction({ step, now, className }: WaitActionProps) {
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
      return (
        <ReminderButton
          kind="payment"
          clientRelationshipId={step.relationshipId}
          itemId={step.gateId}
          label="Send reminder"
          resentRecently={resentRecently}
          className={className}
        />
      );
    case "milestone-review":
      return (
        <ReminderButton
          kind="milestone"
          clientRelationshipId={step.relationshipId}
          itemId={step.milestoneId}
          label="Nudge"
          variant="quiet"
          resentRecently={resentRecently}
          className={className}
        />
      );
  }
}
