"use client";

import { useActionState } from "react";

import type { DocuSignRecoveryState } from "@/lib/contracts/actions";
import { reconcileContractStatusAction } from "@/lib/contracts/actions";

/**
 * Today Signals "Retry" for a contract whose signed PDF failed to store. Runs
 * the existing DocuSign status sync, which re-runs completion and archival.
 */
export function RetryArchiveButton({
  clientRelationshipId,
  contractId,
}: {
  clientRelationshipId: string;
  contractId: string;
}) {
  const [state, formAction, isPending] = useActionState<DocuSignRecoveryState, FormData>(
    reconcileContractStatusAction.bind(null, clientRelationshipId, contractId),
    { status: "idle" },
  );

  return (
    <form action={formAction} className="at-retry">
      <button type="submit" className="at-retry__btn" disabled={isPending}>
        Retry
      </button>
      <span aria-live="polite" className="at-retry__msg">
        {state.status !== "idle" && state.message ? state.message : null}
      </span>
    </form>
  );
}
