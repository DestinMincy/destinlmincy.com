/**
 * Unit 17 visual pass: screenshots routes at 1440 and 390 wide, light and
 * dark, and fails if any phone render scrolls horizontally.
 *
 * Needs a dev server started with the visual auth stub and the visual DB:
 *   VISUAL_AUTH_STUB=1 ADMIN_EMAILS=admin@visual.test \
 *   DATABASE_URL=.../destinlmincy_visual npx next dev -p 3217
 * then:
 *   DATABASE_URL=.../destinlmincy_visual npx tsx tests/visual/shoot.ts [filter...]
 *
 * Screenshots land in test-results/visual/ (gitignored).
 */
import { mkdirSync } from "node:fs";

import { PrismaPg } from "@prisma/adapter-pg";
import { chromium } from "@playwright/test";
import { Pool } from "pg";

import { PrismaClient } from "../../lib/generated/prisma/client";
import { ROUTES } from "./routes";

const BASE = process.env.VISUAL_BASE_URL ?? "http://127.0.0.1:3217";
const OUT = "test-results/visual";
const WIDTHS = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
] as const;
const THEMES = ["light", "dark"] as const;

async function resolveIds(): Promise<Record<string, string>> {
  const prisma = new PrismaClient({
    adapter: new PrismaPg(new Pool({ connectionString: process.env.DATABASE_URL }), {
      disposeExternalPool: true,
    }),
  });
  try {
    const laurel = await prisma.clientRelationship.findUniqueOrThrow({ where: { slug: "laurel-bakery" } });
    const project = await prisma.project.findFirstOrThrow({ where: { clientRelationshipId: laurel.id, name: "Order system" } });
    const milestone = await prisma.milestone.findFirstOrThrow({ where: { projectId: project.id, title: "Order dashboard" } });
    const gate = await prisma.paymentGate.findFirstOrThrow({ where: { clientRelationshipId: laurel.id, label: "Milestone 2" } });
    const site = await prisma.applicationSite.findFirstOrThrow({ where: { clientRelationshipId: laurel.id, name: "Order system" } });
    const sub = await prisma.subscriptionReference.findFirstOrThrow({ where: { clientRelationshipId: laurel.id } });
    const template = await prisma.contractTemplate.findFirstOrThrow({ where: { name: "Project agreement" } });
    const draftTemplate = await prisma.contractTemplate.findFirstOrThrow({ where: { status: "DRAFT" } });
    const ids: Record<string, string> = {
      rel: laurel.id,
      project: project.id,
      milestone: milestone.id,
      gate: gate.id,
      site: site.id,
      sub: sub.id,
      template: template.id,
      draftTemplate: draftTemplate.id,
    };
    try {
      const note = await (prisma as unknown as { note?: { findFirst: () => Promise<{ id: string } | null> } }).note?.findFirst();
      if (note) ids.note = note.id;
    } catch {
      // Notes table arrives in R8.
    }
    return ids;
  } finally {
    await prisma.$disconnect();
  }
}

async function main() {
  const filters = process.argv.slice(2);
  const ids = await resolveIds();
  const routes = ROUTES.filter(
    (r) => filters.length === 0 || filters.some((f) => r.name.startsWith(f) || r.path.includes(f)),
  );
  mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({ channel: "msedge", headless: true });
  const failures: string[] = [];

  for (const route of routes) {
    const path = route.path.replace(/\{(\w+)\}/g, (_, k: string) => {
      if (!ids[k]) throw new Error(`No id for {${k}} in ${route.path}`);
      return ids[k];
    });
    for (const size of WIDTHS) {
      for (const theme of THEMES) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          deviceScaleFactor: 1,
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        if (route.role) {
          await context.addCookies([{ name: "vh_user", value: route.role, url: BASE }]);
        }
        await context.addInitScript((t) => {
          try {
            localStorage.setItem("dlm-theme", t);
          } catch {
            // ignore
          }
        }, theme);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (e) => errors.push(e.message));
        // Clerk pages keep a connection open, so network idle may never come:
        // fall back to the load event plus a short settle.
        const response = await page.goto(BASE + path, { waitUntil: "load", timeout: 120_000 });
        await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => page.waitForTimeout(3_000));
        await page.evaluate(() => document.fonts.ready);
        if (route.prepare) await route.prepare(page);
        const file = `${OUT}/${route.name}-${size.name}-${theme}.png`;
        await page.screenshot({ path: file, fullPage: true });
        const status = response?.status() ?? 0;
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        const problems: string[] = [];
        if (status >= 400 && !route.expectStatus) problems.push(`HTTP ${status}`);
        // Dev can stream notFound() with a 200, so also look for the 404 page itself.
        if (!route.expectStatus && (await page.locator('[class*="m404-"]').count()) > 0) {
          problems.push("rendered the 404 page");
        }
        if (route.expectStatus && status !== route.expectStatus) problems.push(`HTTP ${status}, expected ${route.expectStatus}`);
        if (size.name === "phone" && scrollWidth > 390) problems.push(`scrollWidth ${scrollWidth} > 390`);
        if (errors.length) problems.push(`page errors: ${errors.join("; ").slice(0, 200)}`);
        const line = `${route.name} ${size.name} ${theme}: ${problems.length ? "FAIL " + problems.join(", ") : "ok"} (scrollWidth ${scrollWidth})`;
        console.log(line);
        if (problems.length) failures.push(line);
        await context.close();
      }
    }
  }

  await browser.close();
  if (failures.length) {
    console.error(`\n${failures.length} failing render(s)`);
    process.exitCode = 1;
  } else {
    console.log(`\nall ${routes.length * 4} renders passed`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
