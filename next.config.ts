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
