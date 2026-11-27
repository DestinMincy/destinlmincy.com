import type { Metadata } from "next";
import Link from "next/link";

import "@/app/styles/marketing-c.css";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Page not found",
};

const usualPages = [
  { href: "/services", label: "Services" },
  { href: "/work", label: "Work" },
  { href: "/portal", label: "Client sign-in" },
  { href: "/contact", label: "Contact" },
] as const;

/**
 * M14 404. Renders outside the marketing route group, so it draws the
 * marketing header and footer itself.
 */
export default function NotFound() {
  return (
    <div className="mk-shell">
      <SiteHeader />
      <main id="main">
        <section className="wrap m404">
          <div>
            <p className="disp tab m404__code">404</p>
            <h1 className="disp m404__title">That page isn’t here.</h1>
            <p className="m404__lede">
              It may have moved when the site was rebuilt. These are the pages people usually want.
            </p>
            <ul className="m404__links">
              {usualPages.map((page) => (
                <li key={page.href}>
                  <Link href={page.href}>{page.label}</Link>
                </li>
              ))}
            </ul>
          </div>
          <img
            className="m404__mark"
            src="/img/brand/dlm-logo--hex-112.png"
            alt=""
            aria-hidden="true"
            width="360"
            height="360"
          />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
