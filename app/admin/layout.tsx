import Link from "next/link";
import type { ReactNode } from "react";

import { AdminSidebar, AdminTabBar } from "@/components/admin/AdminNav";
import { AppClerkProvider } from "@/components/auth/AppClerkProvider";
import { AccountMenu } from "@/components/portal/AccountMenu";
import { Icon } from "@/components/ui/Icon";
import { requireAdminForPage } from "@/lib/auth/require-admin";

import "@/app/styles/admin.css";

/**
 * Admin shell (A01 to A31). Every page and action still checks the allowlist
 * itself; this check only keeps the shell from rendering for anyone else.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const user = await requireAdminForPage();
  const email = user.primaryEmailAddress?.emailAddress ?? "";
  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || email || "Account";

  return (
    <AppClerkProvider>
    <div className="admin-shell">
      <AdminSidebar />
      <div className="ad-main">
        <div className="ad-phone-bar">
          <div className="ad-brand">
            <img src="/img/brand/dlm-logo--hex-112.png" alt="Destin L Mincy" width="22" height="22" />
            <span>Operator</span>
          </div>
          <Link href="/admin/search" className="btn btn--sm btn--secondary btn--icon ad-phone-bar__search" aria-label="Search">
            <Icon name="search" />
          </Link>
          <AccountMenu name={name} email={email} showTheme={false} />
        </div>
        <div className="ad-top">
          <form action="/admin/search" method="get" role="search" className="ad-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              name="q"
              aria-label="Search"
              placeholder="Jump to a client, contract or invoice"
              className="ad-search__input"
            />
            <kbd className="ad-search__kbd">Ctrl K</kbd>
          </form>
          <span className="ad-top__spacer" />
          <Link href="/admin/projects/new" className="btn btn--sm btn--secondary">
            New project
          </Link>
          <Link href="/admin/relationships/new" className="btn btn--sm btn--primary">
            New relationship
          </Link>
          <AccountMenu name={name} email={email} showTheme={false} />
        </div>
        <main id="main" className="ad-content">
          {children}
        </main>
        <AdminTabBar />
      </div>
    </div>
    </AppClerkProvider>
  );
}
