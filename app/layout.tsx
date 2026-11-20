import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import Script from "next/script";
import type { ReactNode } from "react";

import "@/app/styles/tokens.css";
import "@/app/styles/components.css";
import "@/app/globals.css";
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
    icon: "/img/dlm-logo--hex.svg",
    apple: "/img/brand/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
};

/** Clerk footer links worded as on the M12 and M13 boards. */
const clerkLocalization = {
  signIn: { start: { actionText: "New client?", actionLink: "Create your account" } },
  signUp: { start: { actionText: "Already have an account?", actionLink: "Sign in" } },
};

/**
 * Root document: theme bootstrap (no flash, System follows the OS live) and
 * Clerk. Each surface (marketing, portal, admin) owns its own shell.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <ClerkProvider localization={clerkLocalization}>{children}</ClerkProvider>
      </body>
    </html>
  );
}
