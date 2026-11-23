import Link from "next/link";
import { Fragment, type ReactNode } from "react";

export interface Crumb {
  label: string;
  href?: string;
}

/** Breadcrumb trail; the last item is the current page. */
export function Crumbs({ items }: { items: Crumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="crumb ad-rel-head__crumb">
      {items.map((item, index) => {
        const last = index === items.length - 1;
        return (
          <Fragment key={`${index}-${item.label}`}>
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {last || !item.href ? (
              <span aria-current={last ? "page" : undefined}>{item.label}</span>
            ) : (
              <Link href={item.href}>{item.label}</Link>
            )}
          </Fragment>
        );
      })}
    </nav>
  );
}

/** Breadcrumb, title, optional sub-line and actions (A07, A09 to A14). */
export function WorkPageHead({
  crumbs,
  title,
  sub,
  actions,
}: {
  crumbs: Crumb[];
  title: string;
  sub?: string;
  actions?: ReactNode;
}) {
  return (
    <header>
      <Crumbs items={crumbs} />
      <div className="ad-head">
        <div>
          <h1 className="disp ad-page-title">{title}</h1>
          {sub ? <p className="ad-page-sub">{sub}</p> : null}
        </div>
        {actions ? <div className="ad-head__actions">{actions}</div> : null}
      </div>
    </header>
  );
}
