"use client";

import { useActionState } from "react";

import type { SendToDocuSignState } from "@/lib/contracts/actions";
import { sendContractToDocuSignAction } from "@/lib/contracts/actions";

interface SendToDocuSignButtonProps {
  clientRelationshipId: string;
  contractId: string;
}

export function SendToDocuSignButton({
  clientRelationshipId,
  contractId,
}: SendToDocuSignButtonProps) {
  const boundAction = sendContractToDocuSignAction.bind(
    null,
    clientRelationshipId,
    contractId,
  );

  const [state, formAction, isPending] = useActionState<SendToDocuSignState, FormData>(
    boundAction,
    { status: "idle" },
  );

  if (state.status === "success") {
    return <span className="pill pill--blue">Sent</span>;
  }

  return (
    <form action={formAction}>
      <div aria-live="polite">
        {state.status === "error" ? (
          <p className="ac-msg ac-msg--bad">{state.error}</p>
        ) : null}
      </div>
      <button
        className="btn btn--sm btn--primary"
        type="submit"
        disabled={isPending}
        aria-disabled={isPending}
      >
        {isPending ? "Sending" : "Send to DocuSign"}
      </button>
    </form>
  );
}
