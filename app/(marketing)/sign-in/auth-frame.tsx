import Link from "next/link";
import type { ReactNode } from "react";

import "@/app/styles/marketing-c.css";

/**
 * Page frame for sign-in (M12) and sign-up (M13): the hero still on the left,
 * our own panel with heading and intro on the right, and Clerk's component
 * inside that panel. The marketing header and footer are hidden on these
 * pages (see .mau-page in marketing-c.css), as on the boards.
 */
export function AuthFrame({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <div className="mau-page">
      <div className="mau-aside">
        <picture>
          <source srcSet="/media/hero/hero-landscape-poster.avif" type="image/avif" />
          <img
            className="mau-aside__img mau-aside__img--day"
            src="/media/hero/hero-landscape-poster.jpg"
            alt=""
            aria-hidden="true"
          />
        </picture>
        {/* Hidden unless the theme is dark; lazy, so a light visit never fetches it. */}
        <picture>
          <source srcSet="/media/hero/hero-dusk-landscape-poster.avif" type="image/avif" />
          <img
            className="mau-aside__img mau-aside__img--dusk"
            src="/media/hero/hero-dusk-landscape-poster.jpg"
            alt=""
            aria-hidden="true"
            loading="lazy"
          />
        </picture>
        <div className="mau-aside__inner">
          <Link href="/" className="mau-brand">
            <img src="/img/brand/dlm-logo--hex-112.png" alt="" width="30" height="30" />
            <span className="disp mau-brand__name">Destin L Mincy</span>
          </Link>
          <p className="disp mau-aside__line">
            Your contracts, invoices and milestones, in one place.
          </p>
        </div>
      </div>

      <div className="mau-main">
        <div className="panel mau-card">
          <h1 className="disp mau-card__title">{title}</h1>
          <p className="mau-card__intro">{intro}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
