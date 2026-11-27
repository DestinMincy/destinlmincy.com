"use client";

import { SignOutButton, useClerk } from "@clerk/nextjs";
import { useEffect, useId, useRef, useState } from "react";

import { ThemeControl } from "@/components/theme/ThemeControl";

/**
 * The portal account menu (TH-Theme-control board): initials button, then
 * name, email, the theme control, Account settings (Clerk's profile) and
 * Sign out. Closes on Escape and on an outside click. The admin console
 * reuses it without the theme control, which its sidebar already has.
 */
export function AccountMenu({
  name,
  email,
  showTheme = true,
}: {
  name: string;
  email: string;
  showTheme?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const clerk = useClerk();

  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join("") || "?";

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <div className="acct" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="acct__button"
        aria-label="Account menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        {initials}
      </button>
      {open ? (
        <div className="acct__menu" id={menuId}>
          <div className="acct__who">
            <p className="acct__name">{name}</p>
            <p className="acct__email">{email}</p>
          </div>
          {showTheme ? (
            <div className="acct__theme">
              <p className="lbl">Theme</p>
              <ThemeControl fill />
            </div>
          ) : null}
          <button
            type="button"
            className="acct__item"
            onClick={() => {
              setOpen(false);
              clerk.openUserProfile();
            }}
          >
            Account settings
          </button>
          <SignOutButton>
            <button type="button" className="acct__item acct__item--rule">
              Sign out
            </button>
          </SignOutButton>
        </div>
      ) : null}
    </div>
  );
}
