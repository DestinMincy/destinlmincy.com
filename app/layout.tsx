import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "@/app/styles/tokens.css";
import "@/app/styles/components.css";
import "@/app/styles/shells.css";
import { site } from "@/lib/site";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: site.title,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  openGraph: {
    title: site.title,
    description: site.description,
    url: site.url,
    siteName: site.name,
    images: [
      {
        url: "/img/og-home.png",
        width: 1200,
        height: 630,
        alt: "Destin L Mincy Software and AI Agency",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: site.title,
    description: site.description,
    images: ["/img/og-home.png"],
  },
  icons: {
    icon: "/img/brand/dlm-icon-48.png",
    apple: "/img/brand/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
};

/**
 * Root document: theme bootstrap (no flash, System follows the OS live), the
 * shared styles and the skip link. Each surface (marketing, portal, admin)
 * owns its own shell, and Clerk loads only in the layouts that use it.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* A plain inline script runs while the HTML is parsed, before first
            paint. next/script would queue it behind Next's own bundle. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {/* Clerk loads only where it is used (sign-in, sign-up, admin,
            portal), so public pages do not download its ~1.2 MB of scripts.
            Server-side auth runs in the middleware, which covers every route. */}
        {children}
      </body>
    </html>
  );
}
