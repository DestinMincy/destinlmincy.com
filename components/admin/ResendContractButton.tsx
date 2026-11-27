import { ReminderButton } from "@/components/admin/ReminderButton";

interface ResendContractButtonProps {
  clientRelationshipId: string;
  contractId: string;
  resentRecently: boolean;
  className?: string;
}

/** @deprecated Use `<ReminderButton kind="contract" label="Resend" />`; kept for the relationship contracts page. */
export function ResendContractButton({ contractId, ...props }: ResendContractButtonProps) {
  return <ReminderButton kind="contract" itemId={contractId} label="Resend" {...props} />;
}
