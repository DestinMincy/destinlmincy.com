import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "@/app/styles/tokens.css";
import "@/app/styles/components.css";
import "@/app/styles/shells.css";
import { appUrl, site } from "@/lib/site";
import { THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";

export const metadata: Metadata = {
  // This deployment's own origin, so the share image resolves on the host
  // that serves it (staging serves it; the old production site does not).
  metadataBase: new URL(appUrl()),
  title: {
    default: site.title,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  applicationName: site.name,
  authors: [{ name: site.name, url: `${site.url}/about` }],
  creator: site.name,
  // Defaults for routes that set no share tags of their own. No `url`: it would
  // name the home page as the canonical of every such route. Public pages set
  // theirs through pageMetadata() (lib/seo.ts). The image is
  // app/opengraph-image.jpg (file convention).
  openGraph: {
    title: site.title,
    description: site.description,
    siteName: site.name,
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: site.title,
    description: site.description,
    creator: "@dlmincy",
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
