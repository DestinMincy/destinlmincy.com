import type { Page } from "@playwright/test";

/**
 * Routes the Unit 17 visual pass renders. `{key}` placeholders resolve from
 * the visual seed (see shoot.ts). `name` is the board id where one exists.
 */
export type VisualRoute = {
  name: string;
  path: string;
  role?: "admin" | "client";
  expectStatus?: number;
  prepare?: (page: Page) => Promise<void>;
};

export const ROUTES: VisualRoute[] = [
  // Marketing
  { name: "M01-home", path: "/" },
  { name: "M02-services", path: "/services" },
  { name: "M03-work", path: "/work" },
  { name: "M04-copper-ink", path: "/work/copper-ink" },
  { name: "M05-elatum", path: "/work/elatum" },
  { name: "M06-about", path: "/about" },
  { name: "M07-contact", path: "/contact" },
  { name: "M08-notes", path: "/blog" },
  { name: "M09-article", path: "/blog/introducing-elatum" },
  { name: "M10-terms", path: "/terms" },
  { name: "M11-privacy", path: "/privacy" },
  { name: "M12-sign-in", path: "/sign-in" },
  { name: "M13-sign-up", path: "/sign-up" },
  { name: "M14-404", path: "/no-such-page", expectStatus: 404 },

  // Portal
  { name: "P01-overview", path: "/portal", role: "client" },
  { name: "P03-projects", path: "/portal/projects", role: "client" },
  { name: "P04-project", path: "/portal/projects/{project}", role: "client" },
  {
    // P05: the review card with "What should change?" open. Nothing is sent.
    name: "P05-review",
    path: "/portal/projects/{project}",
    role: "client",
    prepare: async (page) => {
      await page.getByRole("button", { name: "Request changes" }).click();
      await page
        .getByLabel("What should change?")
        .fill("The pickup time column should show the day too, not just the hour.");
    },
  },
  { name: "P06-contracts", path: "/portal/contracts", role: "client" },
  { name: "P07-payments", path: "/portal/payments", role: "client" },
  { name: "P08-subscriptions", path: "/portal/subscriptions", role: "client" },

  // Theme control placements (TH board): portal account menu, admin More sheet.
  {
    name: "TH-account-menu",
    path: "/portal",
    role: "client",
    prepare: async (page) => {
      await page.getByRole("button", { name: "Account menu" }).click();
    },
  },
  {
    name: "TH-more-sheet",
    path: "/admin",
    role: "admin",
    prepare: async (page) => {
      const more = page.getByRole("button", { name: "More" });
      if (await more.isVisible()) await more.click();
    },
  },

  // Admin
  { name: "A00-search", path: "/admin/search?q=laurel", role: "admin" },
  { name: "A00-new-project", path: "/admin/projects/new", role: "admin" },
  { name: "A01-today", path: "/admin", role: "admin" },
  { name: "A02-relationships", path: "/admin/relationships", role: "admin" },
  { name: "A03-relationship-new", path: "/admin/relationships/new", role: "admin" },
  { name: "A04-relationship", path: "/admin/relationships/{rel}", role: "admin" },
  { name: "A05-relationship-edit", path: "/admin/relationships/{rel}/edit", role: "admin" },
  { name: "A06-sites", path: "/admin/relationships/{rel}/applications", role: "admin" },
  { name: "A07-site-form", path: "/admin/relationships/{rel}/applications/new", role: "admin" },
  { name: "A08-projects", path: "/admin/relationships/{rel}/projects", role: "admin" },
  { name: "A09-project-form", path: "/admin/relationships/{rel}/projects/new", role: "admin" },
  { name: "A10-project", path: "/admin/relationships/{rel}/projects/{project}", role: "admin" },
  { name: "A11-milestones", path: "/admin/relationships/{rel}/projects/{project}/milestones", role: "admin" },
  { name: "A12-milestone-form", path: "/admin/relationships/{rel}/projects/{project}/milestones/new", role: "admin" },
  { name: "A13-milestone", path: "/admin/relationships/{rel}/projects/{project}/milestones/{milestone}", role: "admin" },
  { name: "A14-deliverable-new", path: "/admin/relationships/{rel}/projects/{project}/deliverables/new", role: "admin" },
  { name: "A15-contracts", path: "/admin/relationships/{rel}/contracts", role: "admin" },
  { name: "A16-template-new", path: "/admin/contracts/templates/new", role: "admin" },
  { name: "A17-template", path: "/admin/contracts/templates/{template}", role: "admin" },
  { name: "A18-template-edit", path: "/admin/contracts/templates/{draftTemplate}/edit", role: "admin" },
  { name: "A19-generate", path: "/admin/relationships/{rel}/contracts/generate?template={template}", role: "admin" },
  { name: "A20-payments", path: "/admin/relationships/{rel}/payment-gates", role: "admin" },
  // The board is the edit form (Milestone 2), which carries Delete.
  { name: "A21-payment-form", path: "/admin/relationships/{rel}/payment-gates/{gate}/edit", role: "admin" },
  { name: "A22-subscriptions", path: "/admin/relationships/{rel}/subscriptions", role: "admin" },
  { name: "A23-subscription-form", path: "/admin/relationships/{rel}/subscriptions/new", role: "admin" },
  { name: "A28-templates", path: "/admin/contracts/templates", role: "admin" },
  { name: "A24-all-projects", path: "/admin/projects", role: "admin" },
  { name: "A25-all-contracts", path: "/admin/contracts", role: "admin" },
  { name: "A26-all-payments", path: "/admin/payments", role: "admin" },
  { name: "A27-all-subscriptions", path: "/admin/subscriptions", role: "admin" },
  { name: "A29-notes", path: "/admin/notes", role: "admin" },
  { name: "A30-note-editor", path: "/admin/notes/{note}/edit", role: "admin" },
  {
    // A31: the same editor with the Preview tab open. Nothing is saved.
    name: "A31-note-preview",
    path: "/admin/notes/{note}/edit",
    role: "admin",
    prepare: async (page) => {
      await page.getByRole("tab", { name: "Preview" }).click();
      await page.locator(".an-preview__body h2").first().waitFor();
    },
  },
];
