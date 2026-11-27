"use client";

import { useState } from "react";

/**
 * The portal's "Cancel subscription" (owner rule: a client can always
 * cancel; it ends with the paid period). With `confirm`, it asks once inline
 * before submitting: used where the app cancels directly. Without it, the
 * form goes straight to Stripe, whose cancel step confirms.
 */
export function CancelSubscriptionButton({
  action,
  serviceLabel,
  until,
  confirm,
}: {
  action: () => Promise<void>;
  serviceLabel: string;
  /** The paid-period end, formatted, if known. */
  until: string | null;
  confirm: boolean;
}) {
  const [asking, setAsking] = useState(false);

  if (confirm && !asking) {
    return (
      <button className="btn btn--sm btn--quiet" type="button" onClick={() => setAsking(true)}>
        Cancel subscription
      </button>
    );
  }

  return (
    <form action={action} className={asking ? "psub-confirm" : undefined}>
      {asking ? (
        <p className="psub-confirm__text">
          Cancel {serviceLabel.toLowerCase()}?{" "}
          {until
            ? `It continues until ${until}, then stops.`
            : "It stops at the end of the current paid period."}
        </p>
      ) : null}
      <div className="psub-actions">
        <button className={`btn btn--sm ${asking ? "btn--danger" : "btn--quiet"}`} type="submit">
          {asking ? "Yes, cancel it" : "Cancel subscription"}
        </button>
        {asking ? (
          <button className="btn btn--sm btn--secondary" type="button" onClick={() => setAsking(false)}>
            Keep it
          </button>
        ) : null}
      </div>
    </form>
  );
}
