import { ReminderButton } from "@/components/admin/ReminderButton";
import type { ReminderButtonProps } from "@/components/admin/ReminderButton";
import { stepItemId, stepResentRecently } from "@/lib/admin/steps";
import type { ClientStep } from "@/lib/admin/steps";

interface WaitActionProps {
  step: ClientStep;
  now: Date;
  /** Layout class for the Resend form (from the page's CSS file). */
  className?: string;
}

const BUTTON: Record<ClientStep["kind"], Pick<ReminderButtonProps, "kind" | "label" | "variant">> = {
  "contract-signing": { kind: "contract", label: "Resend" },
  "gate-unpaid": { kind: "payment", label: "Send reminder" },
  "milestone-review": { kind: "milestone", label: "Nudge", variant: "quiet" },
};

/**
 * The action cell of a "waiting on the client" row (A01, A04): contract
 * Resend (DocuSign), payment "Send reminder" and milestone "Nudge" (email,
 * Unit 17 R9). Each reads as a disabled "Resent" for 24 hours after a
 * reminder; the server actions enforce the same window.
 */
export function WaitAction({ step, now, className }: WaitActionProps) {
  return (
    <ReminderButton
      {...BUTTON[step.kind]}
      clientRelationshipId={step.relationshipId}
      itemId={stepItemId(step)}
      resentRecently={stepResentRecently(step, now)}
      className={className}
    />
  );
}
