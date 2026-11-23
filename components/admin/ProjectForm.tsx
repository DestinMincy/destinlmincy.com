"use client";

import Link from "next/link";
import { useActionState, type ReactNode } from "react";

import { FormField } from "@/components/admin/FormField";
import type {
  ApplicationSiteStatus,
  ProjectFormState,
  ProjectFormValues,
  ProjectStatus,
} from "@/lib/client-work/types";
import { PROJECT_STATUS_LABELS } from "@/lib/client-work/types";

type ProjectFormAction = (
  prevState: ProjectFormState,
  formData: FormData,
) => Promise<ProjectFormState>;

interface ApplicationSiteOption {
  id: string;
  name: string;
  status: ApplicationSiteStatus;
}

interface ProjectFormProps {
  action: ProjectFormAction;
  applicationSites: ApplicationSiteOption[];
  initialValues: ProjectFormValues;
  submitLabel: string;
  cancelHref: string;
  /** Right-aligned footer control, e.g. Archive project (A09). */
  dangerAction?: ReactNode;
}

/**
 * The status list the A09 board shows: one option per meaning. The schema
 * still has duplicates (ACTIVE and IN_PROGRESS, ON_HOLD and PAUSED, COMPLETE
 * and COMPLETED); a project already on one of the older values keeps it as
 * an extra option so saving never changes its status silently.
 */
const STATUS_OPTIONS: ProjectStatus[] = [
  "PLANNED",
  "IN_PROGRESS",
  "ON_HOLD",
  "COMPLETE",
  "ARCHIVED",
];

export function ProjectForm({
  action,
  applicationSites,
  initialValues,
  submitLabel,
  cancelHref,
  dangerAction,
}: ProjectFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: initialValues,
    errors: {},
  });
  const values = state.status === "idle" ? initialValues : state.values;
  const formKey = state.status === "idle" ? "idle" : JSON.stringify(values);
  const createsNewAssetErrorId = "createsNewAsset-error";
  const statusOptions = STATUS_OPTIONS.includes(values.status)
    ? STATUS_OPTIONS
    : [...STATUS_OPTIONS, values.status];

  return (
    <form
      key={formKey}
      className="panel aw-form"
      action={formAction}
      noValidate
    >
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <FormField id="name" label="Name" error={state.errors.name}>
        {(control) => (
          <input
            {...control}
            className="input"
            type="text"
            required
            maxLength={120}
            defaultValue={values.name}
          />
        )}
      </FormField>

      <div className="aw-form__row">
        <FormField id="status" label="Status" error={state.errors.status}>
          {(control) => (
            <select {...control} className="select" defaultValue={values.status}>
              {statusOptions.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField
          id="applicationSiteId"
          label="Existing application or site"
          error={state.errors.applicationSiteId}
        >
          {(control) => (
            <select
              {...control}
              className="select"
              defaultValue={values.applicationSiteId}
            >
              <option value="">None</option>
              {applicationSites.map((application) => (
                <option key={application.id} value={application.id}>
                  {application.name}
                  {application.status === "ARCHIVED" ? " (archived)" : ""}
                </option>
              ))}
            </select>
          )}
        </FormField>
      </div>

      <div className="aw-check-field">
        <label className="aw-check" htmlFor="createsNewAsset">
          <input
            id="createsNewAsset"
            name="createsNewAsset"
            type="checkbox"
            defaultChecked={values.createsNewAsset}
            aria-invalid={state.errors.createsNewAsset ? true : undefined}
            aria-describedby={
              state.errors.createsNewAsset ? createsNewAssetErrorId : undefined
            }
          />
          <span>This project creates a new application or site</span>
        </label>
        {state.errors.createsNewAsset ? (
          <p className="field-error" id={createsNewAssetErrorId} role="alert">
            {state.errors.createsNewAsset}
          </p>
        ) : null}
      </div>

      <div className="aw-form__row">
        <FormField id="startsAt" label="Start date" error={state.errors.startsAt}>
          {(control) => (
            <input
              {...control}
              className="input"
              type="date"
              defaultValue={values.startsAt}
            />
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
        id="clientDescription"
        label="Client-facing description"
        error={state.errors.clientDescription}
      >
        {(control) => (
          <>
            <textarea
              {...control}
              className="textarea"
              rows={3}
              maxLength={2000}
              defaultValue={values.clientDescription}
            />
            <p className="help">Shows on the client’s project page.</p>
          </>
        )}
      </FormField>

      <FormField
        id="summary"
        label="Internal summary"
        error={state.errors.summary}
      >
        {(control) => (
          <>
            <textarea
              {...control}
              className="textarea"
              rows={3}
              maxLength={2000}
              defaultValue={values.summary}
            />
            <p className="help">Only you see this.</p>
          </>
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
