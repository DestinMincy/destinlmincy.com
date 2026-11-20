"use client";

import { useActionState } from "react";

import type { DocuSignRecoveryState } from "@/lib/contracts/actions";
import {
  recoverContractSendAction,
  reconcileContractStatusAction,
} from "@/lib/contracts/actions";

/**
 * The two admin recovery actions for a contract's DocuSign state (Unit 08).
 *
 * `mode="recover-send"` resolves a contract stuck on a pending send claim.
 * `mode="sync-status"` pulls the envelope's current status for when Connect
 * delivery failed.
 *
 * Both are deliberately explicit, operator-triggered actions rather than
 * anything automatic: recovery can adopt an envelope or clear a send, and the
 * ambiguous case needs a person to look at DocuSign.
 */

const MODES = {
  "recover-send": {
    action: recoverContractSendAction,
    idle: "Recover send",
    pending: "Checking DocuSign",
    describe: "Check DocuSign and resolve the unfinished send",
  },
  "sync-status": {
    action: reconcileContractStatusAction,
    idle: "Sync status",
    pending: "Syncing",
    describe: "Pull the current signature status from DocuSign",
  },
} as const;

interface DocuSignRecoveryButtonProps {
  clientRelationshipId: string;
  contractId: string;
  mode: keyof typeof MODES;
}

export function DocuSignRecoveryButton({
  clientRelationshipId,
  contractId,
  mode,
}: DocuSignRecoveryButtonProps) {
  const config = MODES[mode];
  const boundAction = config.action.bind(
    null,
    clientRelationshipId,
    contractId,
  );

  const [state, formAction, isPending] = useActionState<
    DocuSignRecoveryState,
    FormData
  >(boundAction, { status: "idle" });

  return (
    <form action={formAction}>
      {/* Outcomes are read out as they arrive: these actions report what they
          found at DocuSign, which is the point of running them. */}
      <div aria-live="polite">
        {state.status !== "idle" && state.message ? (
          <p
            className={
              state.status === "error"
                ? "admin-form__error"
                : "admin-empty__note"
            }
            style={{ marginBottom: 4 }}
          >
            {state.message}
          </p>
        ) : null}
      </div>
      <button
        className="button button--secondary"
        type="submit"
        disabled={isPending}
        aria-disabled={isPending}
        title={config.describe}
        style={{ fontSize: "0.8rem", padding: "4px 10px" }}
      >
        {isPending ? config.pending : config.idle}
      </button>
    </form>
  );
}
