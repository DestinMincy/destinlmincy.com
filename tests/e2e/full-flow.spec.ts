/**
 * End-to-end run of the whole app against a dedicated database
 * (`destinlmincy_e2e`), real S3, the DocuSign demo account and Amazon SES.
 * Clerk is replaced by the dev-only stub (`tests/visual/clerk-server-stub.ts`),
 * so this needs `next dev` with VISUAL_AUTH_STUB=1; see tests/e2e/README.md.
 *
 * Steps run in order and share one client relationship.
 */
import { expect as baseExpect, test, type BrowserContext, type Page } from "@playwright/test";
import { Pool } from "pg";

// next dev compiles each route on first visit, so give assertions room.
const expect = baseExpect.configure({ timeout: 30_000 });

const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3219";
const RUN = process.env.E2E_RUN_ID ?? new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
const CLIENT_EMAIL = process.env.E2E_CLIENT_EMAIL ?? "";

test.use({ baseURL: BASE });
test.describe.configure({ mode: "serial", timeout: 180_000 });

const state: { relationshipPath?: string; projectEditPath?: string; projectPath?: string; templateEditPath?: string; contractDownloadPath?: string; noteImagePath?: string; relationshipName: string } = {
  relationshipName: `E2E Bakery ${RUN}`,
};

/**
 * Empties the e2e database before the run, keeping the migration history and
 * the imported notes. Refuses any database not named destinlmincy_e2e.
 */
async function resetDatabase() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) throw new Error("Set E2E_DATABASE_URL to the destinlmincy_e2e database.");
  if (decodeURIComponent(new URL(url).pathname.slice(1)) !== "destinlmincy_e2e") {
    throw new Error("E2E_DATABASE_URL must point at destinlmincy_e2e.");
  }
  const pool = new Pool({ connectionString: url.split("?")[0] });
  try {
    const { rows } = await pool.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'notes')`,
    );
    if (rows.length) {
      await pool.query(`TRUNCATE ${rows.map((r) => `"${r.tablename}"`).join(", ")} CASCADE`);
    }
    await pool.query(`DELETE FROM "notes" WHERE "slug" LIKE 'e2e-%'`);
  } finally {
    await pool.end();
  }
}

test.beforeAll(resetDatabase);

async function as(context: BrowserContext, role: "admin" | "client" | null) {
  await context.clearCookies();
  if (role) await context.addCookies([{ name: "vh_user", value: role, url: BASE }]);
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => {});
}

test("public pages render", async ({ page, context }) => {
  await as(context, null);
  for (const path of ["/", "/work", "/work/copper-ink", "/work/elatum", "/services", "/about", "/contact", "/blog", "/terms", "/privacy"]) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.locator('[class*="m404-"]'), path).toHaveCount(0);
  }
  const feed = await page.request.get("/blog/feed.xml");
  expect(feed.status()).toBe(200);
  expect(await feed.text()).toContain("<rss");
  const missing = await page.goto("/this-page-does-not-exist");
  expect(missing?.status()).toBe(404);
});

test("admin creates a client relationship", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto("/admin/relationships/new");
  await page.getByLabel("Name", { exact: true }).fill(state.relationshipName);
  await page.getByLabel("Company or legal name").fill(`${state.relationshipName} LLC`);
  await page.getByLabel("Lifecycle").selectOption({ label: "Proposal" });
  await page.getByLabel("Primary contact name").fill("Destin Test Client");
  await page.getByLabel("Primary contact email").fill(CLIENT_EMAIL);
  await page.getByRole("button", { name: "Create relationship" }).click();
  await page.waitForURL((url) => /^\/admin\/relationships\/(?!new$)[^/]+$/.test(url.pathname));
  state.relationshipPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { level: 1 })).toContainText(state.relationshipName);
  // Creating it invites the primary contact; no manual invite needed.
  const access = page.getByRole("region", { name: "Portal access" });
  await expect(access).toContainText(CLIENT_EMAIL);
  await expect(access).toContainText(/Invited/i);
  await expect(page.locator("body")).not.toContainText("didn’t go out");
});

test("the invited client is linked on first portal visit", async ({ page, context }) => {
  await as(context, "client");
  const portal = await page.goto("/portal");
  expect(portal?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/^Good (morning|afternoon|evening)/);
  await expect(page.locator("body")).toContainText(state.relationshipName);

  await as(context, "admin");
  await page.goto(state.relationshipPath!);
  await expect(page.getByRole("region", { name: "Portal access" })).not.toContainText(/Invited/i);
});

test("admin adds a site and a project that uses it", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/applications/new`);
  await page.getByLabel("Name", { exact: true }).fill("Order site");
  await page.getByLabel("Type").selectOption({ label: "Web application" });
  await page.getByLabel("Production URL").fill("https://orders.example.com");
  await page.getByRole("button", { name: "Add site or app" }).click();
  await page.waitForURL(/\/applications$/);
  await expect(page.locator("main")).toContainText("Order site");

  await page.goto(`${state.relationshipPath}/projects/new`);
  await page.getByLabel("Name", { exact: true }).fill("Order system");
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "Planned" });
  await page.getByLabel("Existing application or site").selectOption({ label: "Order site" });
  await page.getByLabel("Start date").fill("2026-11-30");
  await page.getByLabel("Target date").fill("2027-01-31");
  await page.getByLabel("Client-facing description").fill("A new online ordering system.");
  await page.getByRole("button", { name: "Save project" }).click();
  await page.waitForURL((url) => /\/projects\/(?!new$)[^/]+$/.test(url.pathname) || /\/projects$/.test(url.pathname));
  await expect(page.locator("main")).toContainText("Order system");
});

test("a required deposit blocks work until it is paid", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/payment-gates/new`);
  await page.getByLabel("Label").fill("50% deposit");
  await page.getByLabel("Payment type").selectOption({ label: "Deposit" });
  await page.getByLabel("Project (optional)").selectOption({ label: "Order system" });
  await page.getByLabel("Amount (optional)").fill("1200");
  await page.getByLabel("Due date (optional)").fill("2026-12-04");
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "Invoice sent" });
  await page.getByLabel("Required before work begins").check();
  await page.getByLabel("Stripe URL (optional)").fill("https://invoice.stripe.com/i/e2e_test_invoice");
  await page.getByRole("button", { name: "Add payment" }).click();
  await page.waitForURL(/\/payment-gates$/);
  await expect(page.locator("main")).toContainText("50% deposit");

  // Work cannot start while the deposit is unpaid.
  await page.goto(`${state.relationshipPath}/projects`);
  await page.getByRole("link", { name: "Order system" }).first().click();
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.waitForURL(/\/edit$/);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "In progress" });
  await page.getByRole("button", { name: "Save project" }).click();
  await expect(page.locator("main")).toContainText(/deposit|payment/i);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Order system");
  state.projectEditPath = new URL(page.url()).pathname;

  // The client sees the invoice with its Pay link.
  await as(context, "client");
  await page.goto("/portal/payments");
  await expect(page.locator("main")).toContainText("50% deposit");
  await expect(page.locator('main a[href="https://invoice.stripe.com/i/e2e_test_invoice"]')).toHaveCount(1);
});

test("admin adds numbered milestones and a deliverable", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/projects`);
  await page.getByRole("link", { name: "Order system" }).first().click();
  await page.waitForURL(/\/projects\/[^/]+$/);
  state.projectPath = new URL(page.url()).pathname;

  const milestones = [
    { title: "Design review", status: "Ready for review", approval: true },
    { title: "Order dashboard", status: "In progress", approval: true },
    { title: "Scratch milestone", status: "Planned", approval: false },
  ];
  for (const m of milestones) {
    await page.goto(`${state.projectPath}/milestones/new`);
    await page.getByLabel("Title").fill(m.title);
    await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: m.status });
    await page.getByLabel("Target date").fill("2026-12-15");
    await page.getByLabel("Client-facing update").fill(`${m.title}: update for the client.`);
    if (m.approval) await page.getByLabel("Client approval").check();
    await page.getByRole("button", { name: "Save milestone" }).click();
    await page.waitForURL((url) => !url.pathname.endsWith("/new"));
  }

  await page.goto(state.projectPath);
  const table = page.getByRole("region", { name: "Milestones" });
  for (const m of milestones) await expect(table).toContainText(m.title);

  await page.getByRole("link", { name: "Add deliverable" }).click();
  await page.getByLabel("Label").fill("Clickable prototype");
  await page.getByLabel("Type").selectOption({ index: 1 });
  await page.getByLabel("Visible to").selectOption({ index: 0 });
  await page.getByLabel("URL (optional)").fill("javascript:alert(1)");
  await page.getByRole("button", { name: /add deliverable|save/i }).click();
  await expect(page.locator("main")).toContainText("http or https");
  await page.getByLabel("URL (optional)").fill("https://prototype.example.com");
  await page.getByRole("button", { name: /add deliverable|save/i }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/new"));
  await page.goto(state.projectPath);
  await expect(page.getByRole("region", { name: "Deliverables" })).toContainText("Clickable prototype");
});

test("client approves a milestone, with Undo inside the 8-second window", async ({ page, context }) => {
  await as(context, "client");
  const portalProjectPath = state.projectPath!.replace(/^.*\/projects\//, "/portal/projects/");
  await page.goto(portalProjectPath);
  const card = page.getByRole("region", { name: /Milestone 1: Design review is ready/ });

  // Undo cancels before anything is recorded.
  await card.getByRole("button", { name: "Approve milestone" }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.waitForTimeout(9_000);
  await page.reload();
  await expect(page.getByRole("region", { name: /Milestone 1: Design review is ready/ })).toBeVisible();

  // Approve for real: recorded after the window closes.
  await page.getByRole("region", { name: /Milestone 1: Design review is ready/ }).getByRole("button", { name: "Approve milestone" }).click();
  await page.waitForTimeout(10_000);
  await page.reload();
  await expect(page.getByRole("region", { name: /Milestone 1: Design review is ready/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Milestones" })).toContainText("Approved");
});

test("client requests changes; admin sees the note", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(state.projectPath!);
  await page.getByRole("region", { name: "Milestones" }).getByRole("link", { name: "Order dashboard" }).first().click();
  await page.waitForURL(/\/milestones\/[^/]+$/);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.waitForURL(/\/edit$/);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "Ready for review" });
  await page.getByRole("button", { name: "Save milestone" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/edit"));

  await as(context, "client");
  const portalProjectPath = state.projectPath!.replace(/^.*\/projects\//, "/portal/projects/");
  await page.goto(portalProjectPath);
  const card = page.getByRole("region", { name: /Order dashboard is ready/ });
  await card.getByRole("button", { name: "Request changes" }).click();
  await page.getByRole("textbox").last().fill("Please make the order buttons larger.");
  await page.getByRole("button", { name: /send|request changes/i }).last().click();
  await expect(page.locator("main")).toContainText(/sent|Destin/i);

  await as(context, "admin");
  await page.goto(state.projectPath!);
  await page.getByRole("region", { name: "Milestones" }).getByRole("link", { name: "Order dashboard" }).first().click();
  await page.waitForURL(/\/milestones\/[^/]+$/);
  await expect(page.locator("main")).toContainText("Please make the order buttons larger.");
});

test("Today lists the waits and sends a payment reminder once a day", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto("/admin");
  await expect(page.getByRole("region", { name: /Waiting on you/ })).toContainText("Please make the order buttons larger.");
  const clients = page.getByRole("region", { name: /Waiting on clients/ });
  await expect(clients).toContainText("Deposit unpaid");
  await clients.getByRole("button", { name: "Send reminder" }).click();
  if (process.env.E2E_EMAIL_READY === "1") {
    await expect(clients).toContainText(/Reminded today/);
    await page.reload();
    await expect(page.getByRole("region", { name: /Waiting on clients/ }).getByRole("button", { name: "Send reminder" })).toHaveCount(0);
  } else {
    // SES cannot send yet: nothing counts as sent and the button stays.
    await expect(clients).toContainText("Could not send the email, so nothing was sent.");
    await page.reload();
    await expect(page.getByRole("region", { name: /Waiting on clients/ }).getByRole("button", { name: "Send reminder" })).toHaveCount(1);
  }
});

test("delete rules for milestones and payments", async ({ page, context }) => {
  await as(context, "admin");
  page.on("dialog", (dialog) => dialog.accept());

  // A milestone with client approval history cannot be deleted.
  await page.goto(state.projectPath!);
  await page.getByRole("region", { name: "Milestones" }).getByRole("link", { name: "Design review" }).first().click();
  await page.waitForURL(/\/milestones\/[^/]+$/);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.waitForURL(/\/edit$/);
  await page.getByRole("button", { name: /Delete milestone/ }).click();
  await expect(page.locator("main")).toContainText("approval history");

  // One without history is deleted, and the numbers of the others stay.
  await page.goto(state.projectPath!);
  await page.getByRole("region", { name: "Milestones" }).getByRole("link", { name: "Scratch milestone" }).first().click();
  await page.waitForURL(/\/milestones\/[^/]+$/);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page.waitForURL(/\/edit$/);
  await page.getByRole("button", { name: /Delete milestone/ }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/edit"));
  await page.goto(state.projectPath!);
  const table = page.getByRole("region", { name: "Milestones" });
  await expect(table).not.toContainText("Scratch milestone");
  await expect(table).toContainText(/2\s*Order dashboard/);

  // An unpaid payment nothing depends on can be deleted.
  await page.goto(`${state.relationshipPath}/payment-gates/new`);
  await page.getByLabel("Label").fill("Extra fee");
  await page.getByRole("button", { name: "Add payment" }).click();
  await page.waitForURL(/\/payment-gates$/);
  await page.getByRole("link", { name: "Extra fee" }).first().click();
  if (!page.url().endsWith("/edit")) {
    const edit = page.getByRole("link", { name: "Edit", exact: true });
    if (await edit.count()) await edit.click();
  }
  await page.getByRole("button", { name: /^Delete/ }).click();
  await page.waitForURL(/\/payment-gates$/);
  await expect(page.locator("main")).not.toContainText("Extra fee");
});

test("paying the deposit lets work start", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/payment-gates`);
  await page.getByRole("link", { name: "50% deposit" }).first().click();
  if (!page.url().endsWith("/edit")) {
    const edit = page.getByRole("link", { name: "Edit", exact: true });
    if (await edit.count()) await edit.click();
  }
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "Paid" });
  await page.getByRole("button", { name: /Save/ }).click();
  await page.waitForURL(/\/payment-gates$/);

  await page.goto(state.projectEditPath!);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "In progress" });
  await page.getByRole("button", { name: "Save project" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/edit"));

  await page.goto("/admin");
  await expect(page.getByRole("region", { name: "Money" })).toContainText("$1,200.00");
  await as(context, "client");
  await page.goto("/portal/payments");
  await expect(page.locator("main")).toContainText(/Paid/);
});

test("cross-client lists and search", async ({ page, context }) => {
  await as(context, "admin");
  for (const [path, text] of [
    ["/admin/relationships", state.relationshipName],
    ["/admin/projects", "Order system"],
    ["/admin/payments", "50% deposit"],
    ["/admin/contracts", "Templates"],
    ["/admin/subscriptions", "Subscriptions"],
  ] as const) {
    await page.goto(path);
    await expect(page.locator("main"), path).toContainText(text);
  }
  await page.goto(`/admin/search?q=${encodeURIComponent("E2E Bakery")}`);
  await expect(page.locator("main")).toContainText(state.relationshipName);
});

test("admin creates a contract template and opens the editor", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto("/admin/contracts/templates/new");
  await page.getByLabel("Template name").fill(`E2E Agreement ${RUN}`);
  await page.getByRole("button", { name: "Create and open editor" }).click();
  await page.waitForURL(/\/edit$/);
  state.templateEditPath = new URL(page.url()).pathname;
});

test("admin builds and publishes the template with typed fees", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(state.templateEditPath!);
  for (const type of ["Heading", "Paragraph", "Fee schedule", "Signature"]) {
    await page.getByLabel("Block type to add").selectOption({ label: type });
    await page.getByRole("button", { name: "Add block" }).click();
  }
  await page.getByLabel("Heading content").fill("Web Application Build Agreement");
  await page.getByLabel("Paragraph content").fill("This agreement covers the order system described in the proposal.");
  await page.getByLabel("Caption").fill("Fee schedule");
  await page.getByLabel("Label, row 1").fill("Deposit");
  await page.getByLabel("When, row 1").fill("On signing");
  await page.getByLabel("Amount, row 1").fill("1200.00");
  await page.getByRole("button", { name: "Add row" }).click();
  await page.getByLabel("Label, row 2").fill("Launch");
  await page.getByLabel("When, row 2").fill("On launch");
  await page.getByLabel("Amount, row 2").fill("1200.50");
  await expect(page.locator("main")).toContainText("$2,400.50");
  await page.getByLabel("Signature content").fill("Signatures");

  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.locator("main")).toContainText("Web Application Build Agreement");
  await page.getByRole("button", { name: "Publish v1" }).click();
  await expect(page.locator("main")).toContainText(/Published|v1/);
  await page.goto("/admin/contracts/templates");
  await expect(page.locator("main")).toContainText(`E2E Agreement ${RUN}`);
  await expect(page.locator("main")).toContainText(/Published/i);
});

test("admin generates the contract PDF into S3; the client cannot see it yet", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/contracts/generate`);
  await page.getByLabel("Contract title").fill(`Order system build agreement ${RUN}`);
  await page.getByLabel("Signer email (required)").fill(CLIENT_EMAIL);
  await page.getByRole("button", { name: "Generate PDF" }).click();
  await expect(page.locator("main")).toContainText("PDF ready", { timeout: 60_000 });

  const pdfLink = page.getByRole("link", { name: "Open PDF" });
  const href = await pdfLink.getAttribute("href");
  expect(href).toBeTruthy();
  const pdf = await page.request.get(href!, { maxRedirects: 5 });
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
  state.contractDownloadPath = href!;

  await as(context, "client");
  await page.goto("/portal/contracts");
  await expect(page.locator("main")).not.toContainText(`Order system build agreement ${RUN}`);
  const hidden = await page.request.get(href!, { maxRedirects: 0 });
  expect(hidden.status()).toBe(404);
});

test("admin sends the contract through DocuSign; the client sees Review and sign", async ({ page, context }) => {
  test.skip(process.env.E2E_DOCUSIGN !== "1", "Set E2E_DOCUSIGN=1 to send a real DocuSign demo envelope.");
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/contracts`);
  await page.getByRole("button", { name: /Send to DocuSign/ }).first().click();
  await expect(page.locator("main")).toContainText(/Out for signature/, { timeout: 90_000 });

  await as(context, "client");
  await page.goto("/portal/contracts");
  await expect(page.locator("main")).toContainText(`Order system build agreement ${RUN}`);
  await expect(page.getByRole("link", { name: /Review and sign/ }).first()).toBeVisible();
});

test("client signs in DocuSign; Sync status records Client signed", async ({ page, context }) => {
  test.skip(process.env.E2E_DOCUSIGN !== "1", "Set E2E_DOCUSIGN=1 to sign a real DocuSign demo envelope.");
  await as(context, "client");
  await page.goto("/portal/contracts");
  const [docusign] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("link", { name: /Review and sign/ }).first().click(),
  ]);
  await docusign.waitForURL((url) => url.host.includes("docusign"), { timeout: 60_000 });
  // DocuSign shows its electronic record disclosure to a signer it has not
  // seen before (accepting it for the test signer is owner-approved).
  const consent = docusign.getByRole("checkbox", { name: /I agree to use electronic records and signatures/ });
  const signHere = docusign.getByRole("button", { name: "Required - Sign Here" });
  await expect(consent.or(signHere).first()).toBeVisible({ timeout: 60_000 });
  if (await consent.isVisible()) {
    // DocuSign's label covers the input, so tick it through the label.
    await docusign.locator('[data-qa="ersd-agree-checkbox-label"]').click();
    await expect(consent).toBeChecked();
    await docusign.getByRole("button", { name: "Continue" }).click();
  }
  await signHere.waitFor({ timeout: 60_000 });
  // Demo accounts flag new senders as spam; dismiss the banner without judging it.
  const close = docusign.getByRole("button", { name: "Close" });
  if (await close.count()) await close.first().click().catch(() => {});
  await docusign.getByRole("button", { name: "Required - Sign Here" }).click();
  const adopt = docusign.getByRole("dialog", { name: "Adopt Your Signature" });
  // The signer is named after the client, not their email address.
  await expect(adopt.getByRole("textbox", { name: "Full Name" })).toHaveValue("Destin Test Client");
  await adopt.getByRole("textbox", { name: "Full Name" }).fill("E2E Test Client");
  await adopt.getByRole("textbox", { name: "Initials" }).fill("ETC");
  await adopt.getByRole("button", { name: "Adopt and Sign" }).click();
  await expect(docusign.getByText("Ready to Finish?")).toBeVisible({ timeout: 30_000 });
  await docusign.getByRole("button", { name: "Finish" }).last().click();
  await docusign.waitForURL((url) => url.host.startsWith("localhost"), { timeout: 90_000 });
  expect(docusign.url()).toContain("event=signing_complete");

  // Locally DocuSign cannot reach the webhook, so the admin syncs.
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/contracts`);
  await page.getByRole("button", { name: "Sync status" }).first().click();
  await expect(page.getByRole("region", { name: "Contracts" })).toContainText("Client signed", { timeout: 60_000 });

  await as(context, "client");
  await page.goto("/portal/contracts");
  await expect(page.locator("main")).toContainText("Signed by you");
});

// A valid 8x8 PNG (solid blue), built at run time so no binary is committed.
function tinyPng(): Buffer {
  return Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGNkYPjPgA0wYRUFAD+aAQ5Ixj9/AAAAAElFTkSuQmCC",
    "base64",
  );
}

test("admin writes a note with an uploaded image and publishes it", async ({ page, context }) => {
  await as(context, "admin");
  const slug = `e2e-${RUN}`;
  await page.goto("/admin/notes/new");
  await page.getByLabel("Title").fill(`E2E note ${RUN}`);
  await page.getByLabel("URL slug").fill(slug);
  await page.getByLabel("Summary").fill("An end-to-end test note.");
  await page.getByLabel("Tags").fill("e2e");
  const body = page.getByLabel("Body (Markdown)");
  await body.fill("This note was written by the end-to-end test.\n\n");
  await body.press("End");

  await page.getByRole("button", { name: "Image" }).click();
  await page.getByLabel("Image file").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") });
  await page.getByLabel("Alt text").fill("A blue square");
  await page.getByRole("button", { name: "Insert image" }).click();
  await expect(page.locator("main")).toContainText("Use a PNG, JPEG, WebP or AVIF image.");

  await page.getByLabel("Image file").setInputFiles({ name: "square.png", mimeType: "image/png", buffer: tinyPng() });
  await page.getByRole("button", { name: "Insert image" }).click();
  await expect(body).toHaveValue(/!\[A blue square\]\(\/media\/notes\/[0-9a-f]{32}\.png\)/, { timeout: 60_000 });
  const src = (await body.inputValue()).match(/\/media\/notes\/[0-9a-f]{32}\.png/)![0];
  state.noteImagePath = src;

  await page.getByRole("tab", { name: "Preview" }).click();
  await expect(page.locator(`img[src="${src}"]`)).toHaveCount(1);
  await page.getByRole("button", { name: "Publish" }).click();
  await page.waitForURL((url) => !url.pathname.endsWith("/new"));

  await as(context, null);
  const article = await page.goto(`/blog/${slug}`);
  expect(article?.status()).toBe(200);
  await expect(page.locator(`img[src="${src}"]`)).toHaveCount(1);
  const image = await page.request.get(src);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toBe("image/png");
  expect(image.headers()["cache-control"]).toContain("immutable");
  const feed = await page.request.get("/blog/feed.xml");
  expect(await feed.text()).toContain(`E2E note ${RUN}`);
});

test("admin creates a Stripe-billed hosting subscription; the client is asked to set up payment", async ({ page, context }) => {
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/subscriptions/new`);
  await page.getByLabel("Service").selectOption({ label: "Hosting" });
  await page.getByLabel("Amount (USD)").fill("forty-five");
  await page.getByRole("button", { name: "Create subscription" }).click();
  await expect(page.getByText("Enter an amount over zero")).toBeVisible();

  await page.getByLabel("Amount (USD)").fill("45");
  await page.getByLabel("Billed").selectOption({ label: "Monthly" });
  await page.getByLabel("Description (optional)").fill("Hosting, backups and updates");
  await page.getByRole("button", { name: "Create subscription" }).click();
  await page.waitForURL(/\/subscriptions$/);
  const list = page.getByRole("region", { name: "Subscriptions" });
  await expect(list).toContainText("$45.00 a month");
  await expect(list).toContainText("Awaiting payment");
  await expect(list).toContainText("Waiting for the client to set up payment");

  await as(context, "client");
  await page.goto("/portal/subscriptions");
  await expect(page.locator("main")).toContainText("$45.00 a month");
  await expect(page.getByRole("button", { name: "Set up payment" })).toBeVisible();
});

test("client sets up payment on Stripe Checkout; admin cancels and keeps it", async ({ page, context }) => {
  test.skip(process.env.E2E_STRIPE !== "1", "Set E2E_STRIPE=1 to pay with a Stripe test card in test mode.");
  test.setTimeout(240_000);

  await as(context, "client");
  await page.goto("/portal/subscriptions");
  await page.getByRole("button", { name: "Set up payment" }).click();
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000 });

  // Stripe's published test card, in test mode only. Checkout's form lives
  // in a Stripe Elements iframe: pick Card in the payment accordion first.
  const form = page.frameLocator('iframe[src*="elements-inner-habanero"]');
  await form
    .locator("[data-testid=payment-accordion-wrapper]")
    .getByText("Card", { exact: true })
    .first()
    .click();
  await form.locator("#payment-numberInput").fill("4242 4242 4242 4242");
  await form.locator("#payment-expiryInput").fill("12 / 34");
  await form.locator("#payment-cvcInput").fill("123");
  await form.locator("#payment-nameInput").fill("Destin Test Client");
  const zip = form.locator("#payment-postalCodeInput");
  if (await zip.isVisible().catch(() => false)) await zip.fill("37862");
  // Do not sign the test customer up for Link.
  const linkOptIn = form.locator("#payment-linkOptInInput");
  if (await linkOptIn.isChecked().catch(() => false)) await linkOptIn.uncheck({ force: true });
  await form.locator("[data-testid=payment-form-submit-button]").click();

  // The checkout return syncs, then moves to a URL that does not sync again.
  await page.waitForURL(/\/portal\/subscriptions\?billing=set-up$/, { timeout: 90_000 });
  await expect(page.locator("main")).toContainText("Payment is set up");
  await expect(page.locator("main")).toContainText("Active");
  await expect(page.locator("main")).toContainText("Renews");
  await expect(page.locator("main")).toContainText("$45.00 a month, by card");

  // Manage billing opens Stripe's portal: card, invoices and cancel.
  await page.getByRole("button", { name: "Manage billing" }).click();
  await page.waitForURL(/billing\.stripe\.com/, { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(/Invoice history|Payment method/i, { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(/Cancel (subscription|plan)/i);

  // The client cancels at any time; it ends with the paid period.
  await page.goto("/portal/subscriptions");
  await page.getByRole("button", { name: "Cancel subscription" }).click();
  await page.waitForURL(/billing\.stripe\.com/, { timeout: 60_000 });
  await page.getByRole("button", { name: /^Cancel (subscription|plan)$/i }).click({ timeout: 60_000 });
  // ?billing=updated syncs, then lands on the plain page.
  await page.waitForURL(/\/portal\/subscriptions$/, { timeout: 90_000 });
  await expect(page.locator("main")).toContainText("Ending");
  await expect(page.locator("main")).toContainText("continues until");
  await expect(page.getByRole("button", { name: "Cancel subscription" })).toHaveCount(0);

  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/subscriptions`);
  const list = page.getByRole("region", { name: "Subscriptions" });
  await expect(list).toContainText("Ends");

  // The admin can undo it, and cancel at period end again.
  await list.getByRole("button", { name: "Keep subscription" }).click();
  await expect(list).toContainText("It renews as before.");
  await expect(list).toContainText("Renews");

  await as(context, "client");
  await page.goto("/portal/subscriptions");
  await expect(page.locator("main")).toContainText("Renews");
  await expect(page.getByRole("button", { name: "Cancel subscription" })).toBeVisible();

  // Leave the test-mode subscription set to end, so it never renews.
  await as(context, "admin");
  await page.goto(`${state.relationshipPath}/subscriptions`);
  await list.getByRole("button", { name: "Cancel at period end" }).click();
  await expect(list).toContainText("It ends when the paid period ends.");
  await expect(list).toContainText("Ends");
});

test("the contact form sends a message", async ({ page, context }) => {
  test.skip(process.env.E2E_CONTACT !== "1", "Set E2E_CONTACT=1 to send a real Formspree message.");
  await as(context, null);
  await page.goto("/contact");
  await page.getByLabel("Name").fill("E2E Test");
  await page.getByLabel("Email").fill(CLIENT_EMAIL);
  await page.getByLabel("Business (optional)").fill("E2E Bakery");
  await page.getByRole("radio", { name: "A website or web app" }).check();
  await page.getByLabel("Describe the task").fill(`End-to-end test message ${RUN}. Please ignore.`);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator("main")).toContainText(`Got it. I’ll reply to ${CLIENT_EMAIL}`, { timeout: 30_000 });
});
