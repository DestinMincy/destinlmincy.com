"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ThemeControl } from "@/components/theme/ThemeControl";
import { Icon, type IconName } from "@/components/ui/Icon";

type Item = { href: string; label: string; icon: IconName };

const SIDEBAR: readonly Item[] = [
  { href: "/admin", label: "Today", icon: "today" },
  { href: "/admin/relationships", label: "Relationships", icon: "clients" },
  { href: "/admin/projects", label: "Projects", icon: "projects" },
  { href: "/admin/contracts", label: "Contracts", icon: "contracts" },
  { href: "/admin/payments", label: "Payments", icon: "payments" },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: "subscriptions" },
  { href: "/admin/notes", label: "Notes", icon: "notes" },
];

const TABS: readonly Item[] = [
  { href: "/admin", label: "Today", icon: "today" },
  { href: "/admin/relationships", label: "Clients", icon: "clients" },
  { href: "/admin/projects", label: "Projects", icon: "projects" },
  { href: "/admin/payments", label: "Payments", icon: "payments" },
];

const MORE: readonly Item[] = [
  { href: "/admin/contracts", label: "Contracts", icon: "contracts" },
  { href: "/admin/subscriptions", label: "Subscriptions", icon: "subscriptions" },
  { href: "/admin/notes", label: "Notes", icon: "notes" },
];

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname.startsWith(href);
}

/** Desktop sidebar: sections, then the icon-only theme control and View site. */
export function AdminSidebar() {
  const pathname = usePathname();
  return (
    <div className="ad-side-col">
    <aside className="ad-side">
      <div className="ad-brand">
        <img src="/img/brand/dlm-logo--hex-112.png" alt="Destin L Mincy" width="24" height="24" />
        <span>Operator</span>
      </div>
      <nav aria-label="Admin" className="ad-side__nav">
        {SIDEBAR.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="ad-side__link"
            aria-current={isActive(pathname, item.href) ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <span className="ad-side__spacer" />
      <div className="ad-side__theme">
        <p className="ad-side__theme-label">Theme</p>
        <ThemeControl iconsOnly fill />
      </div>
      <Link href="/" className="ad-side__site">
        View site
      </Link>
    </aside>
    </div>
  );
}

/**
 * Phone tab bar: Today, Clients, Projects, Payments, More. More opens a bottom
 * sheet with the remaining sections, the theme control and View site.
 */
export function AdminTabBar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const moreActive = !open && MORE.some((item) => isActive(pathname, item.href));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <>
      <nav aria-label="Admin" className="tabbar">
        {TABS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="tabbar__link"
            aria-current={!open && isActive(pathname, item.href) ? "page" : undefined}
          >
            <Icon name={item.icon} size={22} />
            <span className="tabbar__label">{item.label}</span>
          </Link>
        ))}
        <button
          type="button"
          className="tabbar__link"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-current={open || moreActive ? "page" : undefined}
          onClick={() => setOpen(true)}
        >
          <Icon name="more" size={22} />
          <span className="tabbar__label">More</span>
        </button>
      </nav>

      <dialog
        ref={dialogRef}
        className="sheet"
        aria-label="More"
        onClose={() => setOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setOpen(false);
        }}
      >
        <div className="sheet__body">
          <div className="sheet__grip" aria-hidden="true" />
          <p className="sheet__title">More</p>
          <div className="sheet__links">
            {MORE.map((item) => (
              <Link key={item.href} href={item.href} className="sheet__link" onClick={() => setOpen(false)}>
                <Icon name={item.icon} />
                {item.label}
              </Link>
            ))}
          </div>
          <div className="sheet__theme">
            <p className="lbl">Theme</p>
            <ThemeControl fill />
          </div>
          <Link href="/" className="sheet__site">
            View site
          </Link>
        </div>
      </dialog>
    </>
  );
}
