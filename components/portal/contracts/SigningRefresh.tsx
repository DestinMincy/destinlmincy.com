"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const POLL_MS = 20_000;

/**
 * Keeps the contracts list current while a contract waits on the client's
 * signature: DocuSign opens in a new tab, so this re-renders the server page
 * when the window regains focus and every 20 seconds until nothing is
 * awaiting signature. Renders nothing.
 */
export function SigningRefresh({ active }: { active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const refresh = () => router.refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const timer = window.setInterval(refresh, POLL_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, router]);

  return null;
}
