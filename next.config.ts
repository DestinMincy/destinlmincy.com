import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

/**
 * Visual screenshots (tests/visual) need /portal and /admin without a real
 * Clerk session. Only `next dev` with VISUAL_AUTH_STUB=1 swaps the server Clerk
 * module for a cookie-driven stub. `next build` and `next start` run in other
 * phases, so a production server can never load the stub.
 */
export default function config(phase: string): NextConfig {
  const useVisualAuthStub =
    phase === PHASE_DEVELOPMENT_SERVER && process.env.VISUAL_AUTH_STUB === "1";

  return {
    allowedDevOrigins: ["127.0.0.1", "*.ngrok-free.app"],
    reactStrictMode: true,
    poweredByHeader: false,
    // No page here is meant to be framed, so framing is refused outright
    // (clickjacking). There is deliberately no script-src policy.
    async headers() {
      return [
        {
          source: "/(.*)",
          headers: [
            { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
            { key: "X-Frame-Options", value: "DENY" },
            { key: "X-Content-Type-Options", value: "nosniff" },
            { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
            {
              key: "Strict-Transport-Security",
              value: "max-age=63072000; includeSubDomains",
            },
          ],
        },
      ];
    },
    // Unit 17 R5: contract templates became global, so the old per-relationship
    // template URLs move permanently. Generation stays under the relationship.
    async redirects() {
      const old = "/admin/relationships/:id/contracts/templates";
      return [
        {
          source: `${old}/new`,
          destination: "/admin/contracts/templates/new",
          permanent: true,
        },
        {
          source: `${old}/:templateId/edit`,
          destination: "/admin/contracts/templates/:templateId/edit",
          permanent: true,
        },
        {
          source: `${old}/:templateId/generate`,
          destination: "/admin/relationships/:id/contracts/generate?template=:templateId",
          permanent: true,
        },
        {
          source: `${old}/:templateId`,
          destination: "/admin/contracts/templates/:templateId",
          permanent: true,
        },
      ];
    },
    ...(useVisualAuthStub
      ? {
          // Keeps the dev badge out of the screenshots.
          devIndicators: false,
          turbopack: {
            resolveAlias: {
              "@clerk/nextjs/server": "./tests/visual/clerk-server-stub.ts",
            },
          },
        }
      : {}),
  };
}
