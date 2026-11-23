"use client";

import { useRouter } from "next/navigation";
import { useActionState } from "react";

import {
  IDLE_ARCHIVE_ACTION_STATE,
  type ArchiveActionState,
} from "@/lib/client-work/types";

type ArchiveAction = (
  prevState: ArchiveActionState,
  formData: FormData,
) => Promise<ArchiveActionState>;

interface ArchiveButtonProps {
  action: ArchiveAction;
  label: string;
  /**
   * Render a danger button that submits the surrounding form to the archive
   * action (A07, A09 form footers) instead of a standalone link-style form.
   */
  inForm?: boolean;
  /** Visible button text in `inForm` mode. Defaults to "Archive". */
  text?: string;
  /** Where to go after a successful archive in `inForm` mode. */
  redirectTo?: string;
}

export function ArchiveButton({
  action,
  label,
  inForm = false,
  text = "Archive",
  redirectTo,
}: ArchiveButtonProps) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(
    async (prevState: ArchiveActionState, formData: FormData) => {
      const result = await action(prevState, formData);
      if (result.status === "idle" && redirectTo) {
        router.push(redirectTo);
      }
      return result;
    },
    IDLE_ARCHIVE_ACTION_STATE,
  );

  if (inForm) {
    return (
      <span className="aw-archive">
        {state.error ? (
          <span className="field-error" role="alert">
            {state.error}
          </span>
        ) : null}
        <button
          className="btn btn--sm btn--danger"
          type="submit"
          formAction={formAction}
          formNoValidate
          disabled={isPending}
          aria-label={`${text} ${label}`}
        >
          {isPending ? "Archiving" : text}
        </button>
      </span>
    );
  }

  return (
    <form className="archive-form" action={formAction}>
      <button
        className="link-button--danger"
        type="submit"
        disabled={isPending}
        aria-label={`Archive ${label}`}
      >
        {isPending ? "Archiving" : "Archive"}
      </button>
      {state.error ? (
        <span className="field-error" role="alert">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
