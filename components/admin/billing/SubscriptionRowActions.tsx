"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import {
  deleteSubscriptionAction,
  setCancelAtPeriodEndAction,
  syncSubscriptionAction,
  type SubscriptionRowState,
} from "@/app/admin/relationships/[id]/subscriptions/actions";

const IDLE: SubscriptionRowState = { status: "idle" };

/**
 * The actions a subscription row offers (Unit 18), by its state:
 * - Awaiting payment: Sync from Stripe (the webhook may lag) and Delete.
 * - Stripe-billed: Sync from Stripe, then Cancel at period end or Keep.
 * - Legacy (hand-entered): Edit and Delete.
 * Delete asks once more before it runs.
 */
export function SubscriptionRowActions({
  clientRelationshipId,
  subscriptionId,
  kind,
  cancelAtPeriodEnd,
  canceled,
}: {
  clientRelationshipId: string;
  subscriptionId: string;
  kind: "awaiting" | "stripe" | "legacy";
  cancelAtPeriodEnd: boolean;
  canceled: boolean;
}) {
  const [syncState, sync, syncing] = useActionState(
    syncSubscriptionAction.bind(null, clientRelationshipId, subscriptionId),
    IDLE,
  );
  const [cancelState, toggleCancel, toggling] = useActionState(
    setCancelAtPeriodEndAction.bind(null, clientRelationshipId, subscriptionId, !cancelAtPeriodEnd),
    IDLE,
  );
  const [deleteState, remove, deleting] = useActionState(
    deleteSubscriptionAction.bind(null, clientRelationshipId, subscriptionId),
    IDLE,
  );
  const [confirmDelete, setConfirmDelete] = useState(false);

  const busy = syncing || toggling || deleting;
  const latest = [deleteState, cancelState, syncState].find((state) => state.status !== "idle");

  return (
    <div className="asub-actions">
      {kind === "legacy" ? (
        <Link
          className="btn btn--sm btn--quiet"
          href={`/admin/relationships/${clientRelationshipId}/subscriptions/${subscriptionId}/edit`}
        >
          Edit
        </Link>
      ) : (
        <form action={sync}>
          <button className="btn btn--sm btn--quiet" type="submit" disabled={busy}>
            {syncing ? "Syncing" : "Sync from Stripe"}
          </button>
        </form>
      )}

      {kind !== "awaiting" && !canceled ? (
        <form action={toggleCancel}>
          <button
            className={`btn btn--sm ${cancelAtPeriodEnd ? "btn--secondary" : "btn--quiet"}`}
            type="submit"
            disabled={busy}
          >
            {toggling ? "Saving" : cancelAtPeriodEnd ? "Keep subscription" : "Cancel at period end"}
          </button>
        </form>
      ) : null}

      {kind !== "stripe" ? (
        confirmDelete ? (
          <form action={remove}>
            <button className="btn btn--sm btn--danger" type="submit" disabled={busy}>
              {deleting ? "Deleting" : "Confirm delete"}
            </button>
          </form>
        ) : (
          <button className="btn btn--sm btn--quiet" type="button" disabled={busy} onClick={() => setConfirmDelete(true)}>
            Delete
          </button>
        )
      ) : null}

      {latest?.message ? (
        <p className={latest.status === "error" ? "field-error" : "lbl"} role="status">
          {latest.message}
        </p>
      ) : null}
    </div>
  );
}
