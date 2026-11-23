"use client";

import Link from "next/link";
import { useActionState } from "react";

import type { SubscriptionFormState } from "@/app/admin/relationships/[id]/subscriptions/actions";
import { createSubscriptionAction } from "@/app/admin/relationships/[id]/subscriptions/actions";
import { SUBSCRIPTION_STATUS_LABEL } from "@/components/admin/contracts/format";
import { SubscriptionReferenceStatus } from "@/lib/generated/prisma/enums";

const EMPTY_STATE: SubscriptionFormState = { status: "idle", errors: {} };
const STATUSES = Object.values(SubscriptionReferenceStatus);

/** A23 layout for a new subscription; same fields as before the redesign. */
export function NewSubscriptionForm({ clientRelationshipId }: { clientRelationshipId: string }) {
  const boundAction = createSubscriptionAction.bind(null, clientRelationshipId);
  const [state, formAction, isPending] = useActionState<
    SubscriptionFormState,
    FormData
  >(boundAction, EMPTY_STATE);

  return (
    <form className="panel ac-formpanel" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <div className="ad-form__row">
        <div className="field">
          <label htmlFor="serviceType">Service type</label>
          <select
            id="serviceType"
            name="serviceType"
            className="select"
            required
            defaultValue=""
            aria-invalid={state.errors.serviceType ? true : undefined}
            aria-describedby={state.errors.serviceType ? "serviceType-error" : undefined}
          >
            <option value="">Select</option>
            <option value="HOSTING">Hosting</option>
            <option value="MAINTENANCE">Maintenance</option>
          </select>
          {state.errors.serviceType ? (
            <p id="serviceType-error" className="field-error" role="alert">
              {state.errors.serviceType}
            </p>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="status">Status</label>
          <select
            id="status"
            name="status"
            className="select"
            defaultValue="ACTIVE"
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
        <label htmlFor="clerkSubscriptionId">Clerk subscription ID (optional)</label>
        <input
          id="clerkSubscriptionId"
          name="clerkSubscriptionId"
          className="input"
          type="text"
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
          aria-invalid={state.errors.currentPeriodEndsAt ? true : undefined}
          aria-describedby={
            state.errors.currentPeriodEndsAt ? "currentPeriodEndsAt-error" : undefined
          }
        />
        {state.errors.currentPeriodEndsAt ? (
          <p id="currentPeriodEndsAt-error" className="field-error" role="alert">
            {state.errors.currentPeriodEndsAt}
          </p>
        ) : null}
      </div>

      <div className="ac-actions">
        <button className="btn btn--sm btn--primary" type="submit" disabled={isPending}>
          {isPending ? "Saving" : "Create subscription"}
        </button>
        <Link
          className="btn btn--sm btn--secondary"
          href={`/admin/relationships/${clientRelationshipId}/subscriptions`}
        >
          Cancel
        </Link>
      </div>
    </form>
  );
}
