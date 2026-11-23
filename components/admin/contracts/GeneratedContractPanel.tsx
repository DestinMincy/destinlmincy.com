"use client";

import { useActionState } from "react";

import type {
  DocuSignRecoveryState,
  SendToDocuSignState,
} from "@/lib/contracts/actions";
import {
  checkContractSendAction,
  sendContractToDocuSignAction,
} from "@/lib/contracts/actions";
import type { GeneratedContractSummary } from "@/lib/contracts/types";

interface GeneratedContractPanelProps {
  clientRelationshipId: string;
  contract: GeneratedContractSummary;
}

/**
 * A19, right column, after Generate PDF: the "Generated" panel (Open PDF,
 * Send to DocuSign) and, when a send fails part-way, the "DocuSign didn’t
 * confirm the envelope" panel with Check status. The result stays on the
 * generate page; the contracts table shows the same contract.
 */
export function GeneratedContractPanel({
  clientRelationshipId,
  contract,
}: GeneratedContractPanelProps) {
  const [send, sendAction, sending] = useActionState<SendToDocuSignState, FormData>(
    sendContractToDocuSignAction.bind(null, clientRelationshipId, contract.id),
    { status: "idle" },
  );
  const [check, checkAction, checking] = useActionState<
    DocuSignRecoveryState,
    FormData
  >(checkContractSendAction.bind(null, clientRelationshipId, contract.id), {
    status: "idle",
  });

  const sent = send.status === "success";
  const unconfirmed = send.status === "error" && send.unconfirmed === true;

  return (
    <>
      <section className="panel ac-generated" aria-labelledby="generated-heading">
        <h2 className="sub" id="generated-heading">
          Generated
        </h2>
        <p>
          {contract.title}, v{contract.versionNumber}. PDF ready.
        </p>
        <div className="ac-generated__actions">
          <a
            className="btn btn--sm btn--secondary"
            href={`/api/contracts/${contract.id}/download?doc=generated`}
            target="_blank"
            rel="noopener"
          >
            Open PDF
          </a>
          {sent ? (
            <span className="pill pill--blue">Sent</span>
          ) : (
            <form action={sendAction}>
              <button
                className="btn btn--sm btn--primary"
                type="submit"
                disabled={sending}
              >
                {sending ? "Sending" : "Send to DocuSign"}
              </button>
            </form>
          )}
        </div>
        <div aria-live="polite">
          {send.status === "error" && !unconfirmed ? (
            <p className="ac-msg ac-msg--bad">{send.error}</p>
          ) : null}
        </div>
      </section>

      {unconfirmed ? (
        <section className="ac-alert" role="alert">
          <p className="ac-alert__title">DocuSign didn’t confirm the envelope</p>
          <p>It may still have been sent. Check status before resending.</p>
          <form action={checkAction} className="ac-alert__actions">
            <button
              className="btn btn--sm btn--secondary"
              type="submit"
              disabled={checking}
            >
              {checking ? "Checking DocuSign" : "Check status"}
            </button>
          </form>
          <div aria-live="polite">
            {check.status !== "idle" && check.message ? (
              <p className="ac-alert__result">{check.message}</p>
            ) : null}
          </div>
        </section>
      ) : null}
    </>
  );
}
