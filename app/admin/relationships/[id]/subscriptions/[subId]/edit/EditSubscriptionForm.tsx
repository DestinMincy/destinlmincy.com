"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  SERVICE_TYPE_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
} from "@/components/admin/contracts/format";
import { SubscriptionReferenceStatus } from "@/lib/generated/prisma/enums";

import type { SubscriptionFormState } from "../../actions";
import { updateSubscriptionAction } from "../../actions";

interface EditSubscriptionFormProps {
  clientRelationshipId: string;
  subscriptionId: string;
  serviceType: string;
  defaultValues: {
    status: string;
    clerkSubscriptionId: string;
    entitlementKey: string;
    currentPeriodEndsAt: string;
  };
}

const EMPTY_STATE: SubscriptionFormState = { status: "idle", errors: {} };
const STATUSES = Object.values(SubscriptionReferenceStatus);

/**
 * A23 edit form. "Cancel subscription" submits a separate form through the
 * same update action with status CANCELED and the saved values, so unsaved
 * edits in the main form are not sent with it.
 */
export function EditSubscriptionForm({
  clientRelationshipId,
  subscriptionId,
  serviceType,
  defaultValues,
}: EditSubscriptionFormProps) {
  const boundAction = updateSubscriptionAction.bind(
    null,
    clientRelationshipId,
    subscriptionId,
  );
  const [state, formAction, isPending] = useActionState<
    SubscriptionFormState,
    FormData
  >(boundAction, EMPTY_STATE);
  const [cancelState, cancelAction, isCanceling] = useActionState<
    SubscriptionFormState,
    FormData
  >(boundAction, EMPTY_STATE);

  const formError = state.formError ?? cancelState.formError;
  const cancelFormId = `cancel-subscription-${subscriptionId}`;

  return (
    <>
      <form className="panel ac-formpanel" action={formAction} noValidate>
        {formError ? (
          <p className="notice notice--bad" role="alert">
            {formError}
          </p>
        ) : null}

        <div className="ad-form__row">
          <div className="field">
            <label htmlFor="serviceType">Service type</label>
            <select
              id="serviceType"
              className="select"
              disabled
              defaultValue={serviceType}
            >
              <option value={serviceType}>
                {SERVICE_TYPE_LABEL[serviceType] ?? serviceType}
              </option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="status">Status</label>
            <select
              id="status"
              name="status"
              className="select"
              defaultValue={defaultValues.status}
              aria-invalid={state.errors.status ? true : undefined}
              aria-describedby={state.errors.status ? "status-error" : undefined}
            >
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {SUBSCRIPTION_STATUS_LABEL[status]}
                </option>
              ))}
            </select>
            {state.errors.status ? (
              <p id="status-error" className="field-error" role="alert">
                {state.errors.status}
              </p>
            ) : null}
          </div>
        </div>

        <div className="field">
          <label htmlFor="clerkSubscriptionId">
            Clerk subscription ID (optional)
          </label>
          <input
            id="clerkSubscriptionId"
            name="clerkSubscriptionId"
            className="input"
            type="text"
            defaultValue={defaultValues.clerkSubscriptionId}
            placeholder="sub_xxxxxxxxxxxx"
          />
        </div>

        <div className="field">
          <label htmlFor="entitlementKey">Entitlement key (optional)</label>
          <input
            id="entitlementKey"
            name="entitlementKey"
            className="input"
            type="text"
            defaultValue={defaultValues.entitlementKey}
            placeholder="e.g. hosting-basic"
          />
        </div>

        <div className="field">
          <label htmlFor="currentPeriodEndsAt">Current period ends</label>
          <input
            id="currentPeriodEndsAt"
            name="currentPeriodEndsAt"
            className="input"
            type="date"
            defaultValue={defaultValues.currentPeriodEndsAt}
            aria-invalid={state.errors.currentPeriodEndsAt ? true : undefined}
            aria-describedby={
              state.errors.currentPeriodEndsAt
                ? "currentPeriodEndsAt-error"
                : undefined
            }
          />
          {state.errors.currentPeriodEndsAt ? (
            <p id="currentPeriodEndsAt-error" className="field-error" role="alert">
              {state.errors.currentPeriodEndsAt}
            </p>
          ) : null}
        </div>

        <div className="ac-actions">
          <button
            className="btn btn--sm btn--primary"
            type="submit"
            disabled={isPending || isCanceling}
          >
            {isPending ? "Saving" : "Save subscription"}
          </button>
          <Link
            className="btn btn--sm btn--secondary"
            href={`/admin/relationships/${clientRelationshipId}/subscriptions`}
          >
            Cancel
          </Link>
          {defaultValues.status !== "CANCELED" ? (
            <>
              <span className="ac-actions__spacer" />
              <button
                className="btn btn--sm btn--danger"
                type="submit"
                form={cancelFormId}
                disabled={isPending || isCanceling}
              >
                {isCanceling ? "Canceling" : "Cancel subscription"}
              </button>
            </>
          ) : null}
        </div>
      </form>

      {defaultValues.status !== "CANCELED" ? (
        <form id={cancelFormId} action={cancelAction} hidden>
          <input type="hidden" name="status" value="CANCELED" />
          <input
            type="hidden"
            name="clerkSubscriptionId"
            value={defaultValues.clerkSubscriptionId}
          />
          <input
            type="hidden"
            name="entitlementKey"
            value={defaultValues.entitlementKey}
          />
          <input
            type="hidden"
            name="currentPeriodEndsAt"
            value={defaultValues.currentPeriodEndsAt}
          />
        </form>
      ) : null}
    </>
  );
}
