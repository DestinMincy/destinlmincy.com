"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Icon, type IconName } from "@/components/ui/Icon";

const NAV_ITEMS: readonly { href: string; label: string; icon: IconName }[] = [
  { href: "/portal", label: "Overview", icon: "overview" },
  { href: "/portal/projects", label: "Projects", icon: "projects" },
  { href: "/portal/contracts", label: "Contracts", icon: "contracts" },
  { href: "/portal/payments", label: "Payments", icon: "payments" },
  { href: "/portal/subscriptions", label: "Subscriptions", icon: "subscriptions" },
];

function isActive(pathname: string, href: string) {
  return href === "/portal" ? pathname === "/portal" : pathname.startsWith(href);
}

/**
 * Portal navigation. `variant="bar"` is the desktop header nav;
 * `variant="tabs"` is the sticky phone tab bar. Payments carries a gold
 * count of invoices waiting on the client.
 */
export function PortalNav({
  variant,
  paymentsDue,
}: {
  variant: "bar" | "tabs";
  paymentsDue: number;
}) {
  const pathname = usePathname();

  if (variant === "bar") {
    return (
      <nav aria-label="Portal" className="pt-nav">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="pt-nav__link"
            aria-current={isActive(pathname, item.href) ? "page" : undefined}
          >
            {item.label}
            {item.href === "/portal/payments" && paymentsDue > 0 ? (
              <span className="pill pill--gold pt-nav__count">
                {paymentsDue}
                <span className="sr-only"> due</span>
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
    );
  }

  return (
    <nav aria-label="Portal" className="tabbar">
      {NAV_ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="tabbar__link"
          aria-current={isActive(pathname, item.href) ? "page" : undefined}
        >
          <Icon name={item.icon} size={22} />
          {item.href === "/portal/payments" && paymentsDue > 0 ? (
            <span className="tabbar__badge">
              {paymentsDue}
              <span className="sr-only"> due</span>
            </span>
          ) : null}
          <span className="tabbar__label">{item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
