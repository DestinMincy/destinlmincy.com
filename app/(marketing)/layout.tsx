import type { ReactNode } from "react";

import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

/** Public pages: marketing header and the always-dark footer. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mk-shell">
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
    </div>
  );
}
