"use client";

import Link from "next/link";
import { useActionState } from "react";

import type { SubscriptionFormState } from "@/app/admin/relationships/[id]/subscriptions/actions";
import { createSubscriptionAction } from "@/app/admin/relationships/[id]/subscriptions/actions";

const EMPTY_STATE: SubscriptionFormState = { status: "idle", errors: {} };

export interface CoversOption {
  /** "site:<id>" or "project:<id>". */
  value: string;
  label: string;
}

/**
 * A23 new subscription, billed through Stripe (Unit 18). Saving it emails the
 * client to set up payment; nothing is charged until they do.
 */
export function NewSubscriptionForm({
  clientRelationshipId,
  sites,
  projects,
}: {
  clientRelationshipId: string;
  sites: CoversOption[];
  projects: CoversOption[];
}) {
  const boundAction = createSubscriptionAction.bind(null, clientRelationshipId);
  const [state, formAction, isPending] = useActionState<SubscriptionFormState, FormData>(
    boundAction,
    EMPTY_STATE,
  );
  const errors = state.errors;
  // Submitted values come back with an error (React resets the form after
  // its action); empty on first render.
  const value = (name: string, fallback = "") => state.values?.[name] ?? fallback;

  function described(name: keyof SubscriptionFormState["errors"]) {
    return errors[name]
      ? { "aria-invalid": true as const, "aria-describedby": `${name}-error` }
      : {};
  }

  function fieldError(name: keyof SubscriptionFormState["errors"]) {
    return errors[name] ? (
      <p id={`${name}-error`} className="field-error" role="alert">
        {errors[name]}
      </p>
    ) : null;
  }

  return (
    // Remounted when an error returns, so every field, selects included,
    // shows the submitted values (a select ignores a changed default).
    <form
      key={JSON.stringify([state.values, state.errors, state.formError])}
      className="panel ac-formpanel"
      action={formAction}
      noValidate
    >
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <div className="field">
        <label htmlFor="serviceType">Service</label>
        <select id="serviceType" name="serviceType" className="select" required defaultValue={value("serviceType")} {...described("serviceType")}>
          <option value="">Select</option>
          <option value="HOSTING">Hosting</option>
          <option value="MAINTENANCE">Maintenance</option>
        </select>
        {fieldError("serviceType")}
      </div>

      <div className="ad-form__row">
        <div className="field">
          <label htmlFor="amount">Amount (USD)</label>
          <input
            id="amount"
            name="amount"
            className="input"
            type="text"
            inputMode="decimal"
            placeholder="45.00"
            defaultValue={value("amount")}
            required
            {...described("amount")}
          />
          {fieldError("amount")}
        </div>
        <div className="field">
          <label htmlFor="billingInterval">Billed</label>
          <select id="billingInterval" name="billingInterval" className="select" defaultValue={value("billingInterval", "MONTH")} {...described("billingInterval")}>
            <option value="MONTH">Monthly</option>
            <option value="YEAR">Yearly</option>
          </select>
          {fieldError("billingInterval")}
        </div>
      </div>

      {sites.length + projects.length > 0 ? (
        <div className="field">
          <label htmlFor="covers">Covers (optional)</label>
          <select id="covers" name="covers" className="select" defaultValue={value("covers")} {...described("link")}>
            <option value="">Nothing specific</option>
            {sites.length ? (
              <optgroup label="Sites and apps">
                {sites.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {projects.length ? (
              <optgroup label="Projects">
                {projects.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
          {fieldError("link")}
        </div>
      ) : null}

      <div className="field">
        <label htmlFor="description">Description (optional)</label>
        <input
          id="description"
          name="description"
          className="input"
          type="text"
          maxLength={200}
          placeholder="Shown on the client’s Stripe receipts"
          defaultValue={value("description")}
          {...described("description")}
        />
        {fieldError("description")}
      </div>

      <p className="lbl">
        Saving emails the client to set up payment. Their card is charged when they do, then
        automatically each period.
      </p>

      <div className="ac-actions">
        <button className="btn btn--sm btn--primary" type="submit" disabled={isPending}>
          {isPending ? "Saving" : "Create subscription"}
        </button>
        <Link className="btn btn--sm btn--secondary" href={`/admin/relationships/${clientRelationshipId}/subscriptions`}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
