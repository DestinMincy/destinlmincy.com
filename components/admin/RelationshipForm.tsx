"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import type { ReactNode } from "react";

import type {
  RelationshipFieldName,
  RelationshipFormState,
  RelationshipFormValues,
  SimpleActionState,
} from "@/lib/relationships/types";
import { LIFECYCLE_LABELS, LIFECYCLE_VALUES } from "@/lib/relationships/types";

type RelationshipFormAction = (
  prevState: RelationshipFormState,
  formData: FormData,
) => Promise<RelationshipFormState>;

type LifecycleAction = (prevState: SimpleActionState, formData: FormData) => Promise<SimpleActionState>;

interface RelationshipFormProps {
  action: RelationshipFormAction;
  initialValues: RelationshipFormValues;
  submitLabel: string;
  cancelHref: string;
  /** A05 only: sets the lifecycle to Archived through the lifecycle action. */
  archiveAction?: LifecycleAction;
  /** Where to go once archived. */
  archivedHref?: string;
}

/**
 * Shared create (A03) and edit (A05) form for a client relationship. Server
 * actions own validation and persistence; this renders values and the field
 * errors returned from the last submission.
 */
export function RelationshipForm({
  action,
  initialValues,
  submitLabel,
  cancelHref,
  archiveAction,
  archivedHref,
}: RelationshipFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    values: initialValues,
    errors: {},
  });
  const router = useRouter();
  const [archiving, startArchive] = useTransition();
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const values = state.status === "idle" ? initialValues : state.values;
  // Archived is not offered for a new relationship; it stays selectable for
  // one that is already archived so saving does not silently change it.
  const lifecycles = LIFECYCLE_VALUES.filter((v) => v !== "ARCHIVED" || values.lifecycle === "ARCHIVED");

  function archive() {
    if (!archiveAction) return;
    setArchiveError(null);
    startArchive(async () => {
      const data = new FormData();
      data.set("lifecycle", "ARCHIVED");
      const result = await archiveAction({ status: "idle" }, data);
      if (result.status === "error") {
        setArchiveError(result.error ?? "Something went wrong while saving. Try again.");
        return;
      }
      if (archivedHref) router.push(archivedHref);
      router.refresh();
    });
  }

  function field(
    id: RelationshipFieldName,
    label: string,
    control: (props: {
      id: string;
      name: string;
      "aria-invalid": true | undefined;
      "aria-describedby": string | undefined;
    }) => ReactNode,
    help?: string,
  ) {
    const error = state.errors[id];
    const describedBy = [help ? `${id}-help` : null, error ? `${id}-error` : null].filter(Boolean).join(" ");
    return (
      <div className="field">
        <label htmlFor={id}>{label}</label>
        {control({
          id,
          name: id,
          "aria-invalid": error ? true : undefined,
          "aria-describedby": describedBy || undefined,
        })}
        {help ? (
          <p className="help" id={`${id}-help`}>
            {help}
          </p>
        ) : null}
        {error ? (
          <p className="field-error" id={`${id}-error`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <form className="panel ar-form" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad" role="alert">
          {state.formError}
        </p>
      ) : null}

      <div className="ad-form__row">
        {field(
          "name",
          "Name",
          (p) => <input {...p} className="input" type="text" required maxLength={120} defaultValue={values.name} />,
          "How you refer to them. Shows in the portal header.",
        )}
        {field(
          "legalName",
          "Company or legal name",
          (p) => <input {...p} className="input" type="text" maxLength={200} defaultValue={values.legalName} />,
          "Used on contracts.",
        )}
      </div>

      {field("lifecycle", "Lifecycle", (p) => (
        <select {...p} className="select" defaultValue={values.lifecycle}>
          {lifecycles.map((value) => (
            <option key={value} value={value}>
              {LIFECYCLE_LABELS[value]}
            </option>
          ))}
        </select>
      ))}

      <p className="sub ar-form__section">Primary contact</p>
      <div className="ad-form__row">
        {field("primaryContactName", "Primary contact name", (p) => (
          <input
            {...p}
            className="input"
            type="text"
            maxLength={120}
            autoComplete="off"
            defaultValue={values.primaryContactName}
          />
        ))}
        {field(
          "primaryContactEmail",
          "Primary contact email",
          (p) => (
            <input
              {...p}
              className="input"
              type="email"
              maxLength={254}
              autoComplete="off"
              defaultValue={values.primaryContactEmail}
            />
          ),
          "Inviting this email links their sign-in to this client.",
        )}
      </div>
      {field("primaryContactPhone", "Primary contact phone", (p) => (
        <input
          {...p}
          className="input"
          type="tel"
          maxLength={40}
          autoComplete="off"
          defaultValue={values.primaryContactPhone}
        />
      ))}
      {field(
        "summary",
        "Notes and status summary",
        (p) => <textarea {...p} className="textarea" rows={4} maxLength={2000} defaultValue={values.summary} />,
        "Only you see this.",
      )}

      {archiveError ? (
        <p className="notice notice--bad" role="alert">
          {archiveError}
        </p>
      ) : null}

      <div className="hair ar-form__actions">
        <button className="btn btn--sm btn--primary" type="submit" disabled={isPending || archiving}>
          {submitLabel}
        </button>
        <Link className="btn btn--sm btn--secondary" href={cancelHref}>
          Cancel
        </Link>
        {archiveAction && values.lifecycle !== "ARCHIVED" ? (
          <>
            <span className="ad-form__actions-spacer" />
            <button
              className="btn btn--sm btn--danger"
              type="button"
              onClick={archive}
              disabled={isPending || archiving}
            >
              Archive relationship
            </button>
          </>
        ) : null}
      </div>
    </form>
  );
}
