import Link from "next/link";

import { Icon } from "@/components/ui/Icon";
import { marketingNav } from "@/lib/site";

/**
 * Marketing header (M01 to M14). Desktop: inline nav. Phone: logo plus a menu
 * button that opens the same links (a native disclosure, so it works without
 * JavaScript).
 */
export function SiteHeader() {
  return (
    <header className="mk-header">
      <div className="mk-header__bar">
        <Link href="/" className="mk-brand">
          <img src="/img/brand/dlm-logo--hex.png" alt="" width="30" height="30" />
          <span className="disp mk-brand__name">Destin L Mincy</span>
        </Link>

        <nav aria-label="Main" className="mk-nav">
          {marketingNav.map((item) => (
            <Link key={item.href} href={item.href} className="mk-nav__link">
              {item.label}
            </Link>
          ))}
          <Link href="/contact" className="btn btn--sm btn--primary">
            Tell me the task
          </Link>
        </nav>

        <details className="mk-menu">
          <summary className="btn btn--sm btn--secondary btn--icon" aria-label="Open menu">
            <span className="mk-menu__open">
              <Icon name="menu" />
            </span>
            <span className="mk-menu__close">
              <Icon name="close" />
            </span>
          </summary>
          <nav aria-label="Main" className="mk-menu__panel">
            {marketingNav.map((item) => (
              <Link key={item.href} href={item.href} className="mk-menu__link">
                {item.label}
              </Link>
            ))}
            <Link href="/contact" className="btn btn--primary">
              Tell me the task
            </Link>
          </nav>
        </details>
      </div>
    </header>
  );
}
