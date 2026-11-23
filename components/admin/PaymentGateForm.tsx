"use client";

import Link from "next/link";
import { useActionState } from "react";

import { FormField } from "@/components/admin/FormField";
import { GATE_STATUS_LABEL } from "@/components/admin/contracts/format";
import type {
  PaymentGateFormState,
  PaymentGateFormValues,
} from "@/lib/payment-gates/types";
import {
  PAYMENT_GATE_STATUS_VALUES,
  PAYMENT_GATE_TYPE_LABELS,
  PAYMENT_GATE_TYPE_VALUES,
} from "@/lib/payment-gates/types";

type PaymentGateAction = (
  prevState: PaymentGateFormState,
  formData: FormData,
) => Promise<PaymentGateFormState>;

interface ProjectOption {
  id: string;
  name: string;
}

interface PaymentGateFormProps {
  action: PaymentGateAction;
  initialValues: PaymentGateFormValues;
  projects: ProjectOption[];
  submitLabel: string;
  cancelHref: string;
}

/** A21: the payment (gate) form for both new and edit. */
export function PaymentGateForm({
  action,
  initialValues,
  projects,
  submitLabel,
  cancelHref,
}: PaymentGateFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: initialValues,
    errors: {},
  });

  const values = state.status === "idle" ? initialValues : state.values;
  const requiredError = state.errors.requiredBeforeWork;

  return (
    <form className="panel ac-formpanel" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <FormField id="label" label="Label" error={state.errors.label}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            required
            maxLength={200}
            defaultValue={values.label}
            placeholder="e.g. 50% deposit"
          />
        )}
      </FormField>

      <div className="ad-form__row">
        <FormField
          id="paymentType"
          label="Payment type"
          error={state.errors.paymentType}
        >
          {(control) => (
            <select {...control} className="select" defaultValue={values.paymentType}>
              {PAYMENT_GATE_TYPE_VALUES.map((t) => (
                <option key={t} value={t}>
                  {PAYMENT_GATE_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField
          id="projectId"
          label="Project (optional)"
          error={state.errors.projectId}
        >
          {(control) => (
            <select {...control} className="select" defaultValue={values.projectId}>
              <option value="">None</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      <div className="ad-form__row">
        <FormField
          id="amount"
          label="Amount (optional)"
          error={state.errors.amount}
        >
          {(control) => (
            <input
              {...control}
              className="input"
              type="number"
              min="0"
              step="0.01"
              defaultValue={values.amount}
              placeholder="e.g. 1500.00"
            />
          )}
        </FormField>

        <FormField
          id="currency"
          label="Currency"
          error={state.errors.currency}
        >
          {(control) => (
            <input
              {...control}
              className="input"
              type="text"
              maxLength={3}
              defaultValue={values.currency}
              placeholder="USD"
            />
          )}
        </FormField>
      </div>

      <div className="ad-form__row">
        <FormField
          id="dueDate"
          label="Due date (optional)"
          error={state.errors.dueDate}
        >
          {(control) => (
            <input
              {...control}
              className="input"
              type="date"
              defaultValue={values.dueDate}
            />
          )}
        </FormField>

        <FormField id="status" label="Status" error={state.errors.status}>
          {(control) => (
            <select {...control} className="select" defaultValue={values.status}>
              {PAYMENT_GATE_STATUS_VALUES.map((s) => (
                <option key={s} value={s}>
                  {GATE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      <div className="ac-check-row">
        <label className="check">
          <input
            id="requiredBeforeWork"
            name="requiredBeforeWork"
            type="checkbox"
            value="true"
            defaultChecked={values.requiredBeforeWork}
            aria-invalid={requiredError ? true : undefined}
            aria-describedby={requiredError ? "requiredBeforeWork-error" : undefined}
          />
          Required before work begins
        </label>
        {requiredError ? (
          <p className="field-error" id="requiredBeforeWork-error" role="alert">
            {requiredError}
          </p>
        ) : null}
      </div>

      <p className="sub ac-section">Stripe</p>

      <FormField
        id="stripeId"
        label="Stripe invoice / payment link ID (optional)"
        error={state.errors.stripeId}
      >
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            defaultValue={values.stripeId}
            placeholder="in_... or plink_..."
          />
        )}
      </FormField>

      <FormField
        id="stripeUrl"
        label="Stripe URL (optional)"
        error={state.errors.stripeUrl}
      >
        {(control) => (
          <>
            <input
              {...control}
              className="input"
              type="url"
              defaultValue={values.stripeUrl}
              placeholder="https://invoice.stripe.com/i/..."
            />
            <p className="help">This is the link the client’s Pay invoice button opens.</p>
          </>
        )}
      </FormField>

      <div className="ac-actions">
        <button
          className="btn btn--sm btn--primary"
          type="submit"
          disabled={isPending}
        >
          {isPending ? "Saving" : submitLabel}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
