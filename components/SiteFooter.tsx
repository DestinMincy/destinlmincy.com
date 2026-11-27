import Link from "next/link";

import { ThemeControl } from "@/components/theme/ThemeControl";
import { footerColumns } from "@/lib/site";

/**
 * Marketing footer (dark in both themes). Bottom row carries Terms, Privacy and
 * the theme control; on phone the control takes its own full-width row.
 */
export function SiteFooter() {
  return (
    <footer className="mk-footer">
      <div className="mk-footer__inner">
        <div className="mk-footer__top">
          <div className="mk-footer__brand">
            <img src="/img/brand/dlm-logo--hex-112.png" alt="Destin L Mincy" width="56" height="56" />
            <div>
              <p className="disp mk-footer__name">Destin L Mincy</p>
              <p className="mk-footer__tag">software &amp; AI agency, Maryville, Tennessee</p>
            </div>
          </div>
          <Link href="/contact" className="btn mk-footer__cta">
            Tell me the task
          </Link>
        </div>

        <div className="mk-footer__cols">
          {footerColumns.map((col) => (
            <div key={col.title} className="mk-footer__col">
              <p className="mk-footer__col-title">{col.title}</p>
              {col.links.map((link) => (
                <Link key={link.label} href={link.href}>
                  {link.label}
                </Link>
              ))}
            </div>
          ))}
        </div>

        <div className="mk-footer__legal">
          <p>© {new Date().getFullYear()} Destin L Mincy</p>
          <span className="mk-footer__spacer" />
          <Link href="/terms">Terms of service</Link>
          <Link href="/privacy">Privacy policy</Link>
          <div className="mk-footer__theme">
            <ThemeControl variant="inverse" />
          </div>
        </div>
      </div>
    </footer>
  );
}
