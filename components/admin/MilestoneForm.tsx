"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";

import { FormField } from "@/components/admin/FormField";
import type {
  MilestoneFormState,
  MilestoneFormValues,
} from "@/lib/milestones/types";
import {
  MILESTONE_STATUS_LABELS,
  MILESTONE_STATUS_VALUES,
} from "@/lib/milestones/types";

type MilestoneAction = (
  prevState: MilestoneFormState,
  formData: FormData,
) => Promise<MilestoneFormState>;

export interface PaymentGateOption {
  id: string;
  label: string;
}

interface MilestoneFormProps {
  action: MilestoneAction;
  initialValues: MilestoneFormValues;
  paymentGates: PaymentGateOption[];
  submitLabel: string;
  cancelHref: string;
  /** The milestone's `updatedAt` when the edit page loaded (ISO string). */
  concurrencyToken?: string;
  /** Right-aligned footer control: Delete milestone (A12). */
  dangerAction?: ReactNode;
}

export function MilestoneForm({
  action,
  initialValues,
  paymentGates,
  submitLabel,
  cancelHref,
  concurrencyToken,
  dangerAction,
}: MilestoneFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: initialValues,
    errors: {},
  });

  const values = state.status === "idle" ? initialValues : state.values;
  const approvalHelpId = "approvalRequired-help";
  const approvalErrorId = "approvalRequired-error";

  return (
    <form className="panel aw-form" action={formAction} noValidate>
      {concurrencyToken ? (
        <input type="hidden" name="concurrencyToken" value={concurrencyToken} />
      ) : null}
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <FormField id="title" label="Title" error={state.errors.title}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            required
            maxLength={200}
            defaultValue={values.title}
          />
        )}
      </FormField>

      <div className="aw-form__row">
        <FormField id="status" label="Status" error={state.errors.status}>
          {(control) => (
            <select {...control} className="select" defaultValue={values.status}>
              {MILESTONE_STATUS_VALUES.map((s) => (
                <option key={s} value={s}>
                  {MILESTONE_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField
          id="targetDate"
          label="Target date"
          error={state.errors.targetDate}
        >
          {(control) => (
            <input
              {...control}
              className="input"
              type="date"
              defaultValue={values.targetDate}
            />
          )}
        </FormField>
      </div>

      <FormField
        id="clientFacingUpdate"
        label="Client-facing update"
        error={state.errors.clientFacingUpdate}
      >
        {(control) => (
          <textarea
            {...control}
            className="textarea"
            rows={3}
            maxLength={4000}
            defaultValue={values.clientFacingUpdate}
            placeholder="What clients see in the portal about this milestone"
          />
        )}
      </FormField>

      <div className="aw-check-field">
        <label className="aw-check" htmlFor="approvalRequired">
          <input
            id="approvalRequired"
            name="approvalRequired"
            type="checkbox"
            value="true"
            defaultChecked={values.approvalRequired}
            aria-invalid={state.errors.approvalRequired ? true : undefined}
            aria-describedby={
              state.errors.approvalRequired
                ? `${approvalHelpId} ${approvalErrorId}`
                : approvalHelpId
            }
          />
          <span>Client approval</span>
        </label>
        <p className="help aw-check-help" id={approvalHelpId}>
          The client must approve before this milestone is complete.
        </p>
        {state.errors.approvalRequired ? (
          <p className="field-error aw-check-help" id={approvalErrorId} role="alert">
            {state.errors.approvalRequired}
          </p>
        ) : null}
      </div>

      <FormField
        id="paymentDependencyId"
        label="Payment dependency (optional)"
        error={state.errors.paymentDependencyId}
      >
        {(control) => (
          <select
            {...control}
            className="select"
            defaultValue={values.paymentDependencyId}
          >
            <option value="">No dependency</option>
            {paymentGates.map((gate) => (
              <option key={gate.id} value={gate.id}>
                {gate.label}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <div className="hair aw-form__actions">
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
        {dangerAction ? (
          <>
            <span className="aw-form__spacer" />
            {dangerAction}
          </>
        ) : null}
      </div>
    </form>
  );
}
