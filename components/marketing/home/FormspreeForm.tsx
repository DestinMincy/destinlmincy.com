"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { HexIcon } from "@/components/marketing/home/HexIcon";
import { site } from "@/lib/site";

const FORMSPREE_ACTION = `https://formspree.io/f/${site.formspreeFormId}`;

/** Two business days from now (weekends skipped), e.g. "Thursday, November 20". */
function replyByDate(from = new Date()): string {
  const date = new Date(from);
  let added = 0;
  while (added < 2) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
}

type FormspreeFormProps = {
  className: string;
  children: ReactNode;
};

/**
 * Posts to Formspree. Without JavaScript it is a plain form POST (the original
 * mechanism). With JavaScript it posts the same fields with `Accept: application/json`
 * and replaces itself with the sent state; if that request fails it falls back
 * to the plain POST.
 */
export function FormspreeForm({ className, children }: FormspreeFormProps) {
  const [sentTo, setSentTo] = useState<{ email: string; by: string } | null>(null);
  const [pending, setPending] = useState(false);
  const sentRef = useRef<HTMLDivElement>(null);
  const gotchaId = useId();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    try {
      const response = await fetch(FORMSPREE_ACTION, {
        method: "POST",
        body: data,
        headers: { Accept: "application/json" },
      });
      if (!response.ok) throw new Error(`Formspree ${response.status}`);
      setSentTo({ email: String(data.get("email") ?? ""), by: replyByDate() });
      requestAnimationFrame(() => sentRef.current?.focus());
    } catch {
      setPending(false);
      form.submit();
    }
  }

  if (sentTo) {
    return (
      <div ref={sentRef} className="mk-sec-sent" role="status" tabIndex={-1}>
        <HexIcon tone="ok" width={20} height={22} />
        <p className="mk-sec-sent__title">
          Got it. I’ll reply to {sentTo.email} by {sentTo.by}.
        </p>
      </div>
    );
  }

  return (
    <form
      className={className}
      action={FORMSPREE_ACTION}
      method="POST"
      onSubmit={onSubmit}
      aria-busy={pending || undefined}
    >
      {children}
      <div className="mk-sec-gotcha" aria-hidden="true">
        <label htmlFor={gotchaId}>Leave this blank</label>
        <input id={gotchaId} name="_gotcha" type="text" tabIndex={-1} autoComplete="off" />
      </div>
    </form>
  );
}
