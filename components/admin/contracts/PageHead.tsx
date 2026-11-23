import Link from "next/link";
import { Fragment, type ReactNode } from "react";

export interface Crumb {
  label: string;
  href?: string;
}

/**
 * Breadcrumb, display title, optional sub-line and actions: the page head on
 * A16 to A19, A21 and A23. The last crumb is the current page.
 */
export function PageHead({
  crumbs,
  title,
  sub,
  actions,
}: {
  crumbs: Crumb[];
  title: string;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header>
      <nav aria-label="Breadcrumb" className="crumb ac-crumb">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <Fragment key={`${crumb.label}-${index}`}>
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              {last ? (
                <span aria-current="page">{crumb.label}</span>
              ) : crumb.href ? (
                <Link href={crumb.href}>{crumb.label}</Link>
              ) : (
                <span>{crumb.label}</span>
              )}
            </Fragment>
          );
        })}
      </nav>
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">{title}</h1>
          {sub ? <p className="ad-page-sub">{sub}</p> : null}
        </div>
        {actions ? <div className="ac-head-actions">{actions}</div> : null}
      </div>
    </header>
  );
}
