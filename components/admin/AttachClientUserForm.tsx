"use client";

import { useActionState } from "react";

import type { AttachClientUserFormState } from "@/lib/relationships/types";

type AttachClientUserAction = (
  prevState: AttachClientUserFormState,
  formData: FormData,
) => Promise<AttachClientUserFormState>;

interface AttachClientUserFormProps {
  action: AttachClientUserAction;
}

/**
 * Portal access invite (A04). The server action attaches an existing account
 * by verified email, or sends a Clerk invitation when the email has none.
 */
export function AttachClientUserForm({ action }: AttachClientUserFormProps) {
  const [state, formAction, isPending] = useActionState(action, {
    status: "idle",
    email: "",
    errors: {},
  });
  const error = state.errors.email;

  return (
    <form className="ar-inline ar-invite" action={formAction} noValidate>
      {state.formError ? (
        <p className="notice notice--bad ar-inline__error" role="alert">
          {state.formError}
        </p>
      ) : null}
      <div className="field ar-inline__grow">
        <label htmlFor="attach-email">Account email</label>
        <input
          id="attach-email"
          name="email"
          className="input"
          key={`${state.status}:${state.email}`}
          type="email"
          required
          maxLength={254}
          autoComplete="off"
          placeholder="name@business.com"
          defaultValue={state.email}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "attach-email-error" : undefined}
        />
      </div>
      <button className="btn btn--sm btn--primary ar-inline__btn" type="submit" disabled={isPending}>
        Invite
      </button>
      {error ? (
        <p className="field-error ar-inline__error" id="attach-email-error" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
