/**
 * Seeds the dedicated visual-test database with data shaped like the Unit 17
 * boards, so screenshots of /portal and /admin are comparable to them.
 *
 * Wipes every row first, so it refuses to run unless DATABASE_URL points at a
 * database named `destinlmincy_visual` on localhost.
 *
 *   DATABASE_URL=postgresql://.../destinlmincy_visual npx tsx tests/visual/seed.ts
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { PrismaClient } from "../../lib/generated/prisma/client";
import { requireLocalDatabaseUrl } from "../../prisma/local-database";

const url = requireLocalDatabaseUrl(process.env.DATABASE_URL, "tests/visual/seed.ts");
if (url.pathname !== "/destinlmincy_visual") {
  throw new Error(
    `Refusing to seed ${url.hostname}${url.pathname}: only localhost/destinlmincy_visual is allowed.`,
  );
}

const pool = new Pool({ connectionString: url.toString() });
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { disposeExternalPool: true }),
}).$extends({});

const d = (iso: string) => new Date(`${iso}T15:00:00Z`);
// Reminder tracking (Unit 17 R6) is relative to now, so A01 shows the board's
// day counts ("9 days", "Resent today") whenever the screenshots are taken.
const NOW = Date.now();
const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000);

async function wipe() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "client_relationships", "contract_templates" RESTART IDENTITY CASCADE`,
  );
  const extra = await prisma.$queryRawUnsafe<{ tablename: string }[]>(
    `SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename IN ('notes', 'integration_events')`,
  );
  for (const { tablename } of extra) {
    await prisma.$executeRawUnsafe(`TRUNCATE "${tablename}" CASCADE`);
  }
}

async function relationship(
  name: string,
  lifecycle: Parameters<typeof prisma.clientRelationship.create>[0]["data"]["lifecycle"],
  contact: [string, string],
  updatedAt: string,
) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return prisma.clientRelationship.create({
    data: {
      name,
      slug,
      lifecycle,
      legalName: `${name} LLC`,
      primaryContactName: contact[0],
      primaryContactEmail: contact[1],
      createdAt: d("2026-09-01"),
      updatedAt: d(updatedAt),
    },
  });
}

/**
 * Notes (A29 to A31, M08, M09). The wipe empties the notes table, so the two
 * imported posts are re-created by running the migration's own INSERTs
 * (same slugs, dates, summaries, tags and bodies as production), plus one
 * draft and one scheduled note so every A29 filter pill has content.
 */
async function seedNotes() {
  const migration = readFileSync(
    path.join(process.cwd(), "prisma/migrations/20261122140000_add_notes/migration.sql"),
    "utf8",
  ).replace(/\r\n/g, "\n");
  const imports = migration
    .slice(migration.indexOf('INSERT INTO "notes"'))
    .split(/;\s*(?=INSERT INTO "notes")/)
    .map((statement) => statement.trim().replace(/;$/, ""));
  if (imports.length !== 2) throw new Error(`Expected 2 note imports, found ${imports.length}`);
  for (const statement of imports) {
    await prisma.$executeRawUnsafe(statement);
  }

  await prisma.note.create({
    data: {
      title: "What a chatbot is not, and why that matters to your front desk",
      slug: "what-a-chatbot-is-not",
      summary:
        "AI agents are more than chatbots. Here is what Agents-as-a-Service means, what problems it solves, and how I build them.",
      body: [
        "A lot of the conversation around AI has settled into two camps: chatbots you talk to, and automation tools that connect your apps. Agents-as-a-Service is neither of those, exactly.",
        "## What a chatbot is not",
        "A chatbot responds to a prompt and gives you an answer. It does not take action. You ask it to draft an email and it drafts one. You still send it.",
        "That is useful for some things. It is not the same as having someone handle the work.",
        "## What an agent actually does",
        "An agent has a goal and a set of tools. It observes state, decides what to do next, takes an action, and checks whether it got closer to the goal.",
      ].join("\n\n"),
      tags: ["ai-agents", "business"],
      status: "DRAFT",
      createdAt: d("2026-11-18"),
      updatedAt: new Date(NOW - 2 * 60 * 1000),
    },
  });

  // Dec 2, 9:00 a.m. Eastern while that is still ahead; a week out after.
  const board = Date.parse("2026-12-02T14:00:00Z");
  await prisma.note.create({
    data: {
      title: "Five chores I automate first for a new client",
      slug: "five-chores-i-automate-first",
      summary: "The repeatable work I hand to an agent first, and why it pays back fastest.",
      body: "The first week with a new client, I look for the chores that repeat every day.",
      tags: ["automation"],
      status: "PUBLISHED",
      publishedAt: new Date(board > NOW + 24 * 3600 * 1000 ? board : NOW + 7 * 24 * 3600 * 1000),
      createdAt: d("2026-11-17"),
      updatedAt: d("2026-11-17"),
    },
  });
}

async function main() {
  await wipe();
  await seedNotes();

  // ── Laurel Bakery: the portal client (P01 to P08, A04) ──────────────────
  const laurel = await prisma.clientRelationship.create({
    data: {
      name: "Laurel Bakery",
      slug: "laurel-bakery",
      lifecycle: "ACTIVE",
      legalName: "Laurel Bakery LLC",
      primaryContactName: "Sam Ridley",
      primaryContactEmail: "sam@laurelbakery.test",
      primaryContactPhone: "(865) 555-0142",
      summary:
        "Owner runs orders from a shared spreadsheet. Wants pickup times visible to the whole team.",
    },
  });
  await prisma.clientUser.createMany({
    data: [
      {
        clientRelationshipId: laurel.id,
        clerkUserId: "user_visual_client",
        email: "sam@laurelbakery.test",
        name: "Sam Ridley",
      },
      {
        // A04: an invitation not yet accepted.
        clientRelationshipId: laurel.id,
        email: "jo@laurelbakery.test",
        status: "INVITED",
        invitedAt: d("2026-11-17"),
        clerkInvitationId: "inv_visual_jo",
      },
    ],
  });
  const laurelSite = await prisma.applicationSite.create({
    data: {
      clientRelationshipId: laurel.id,
      name: "Order system",
      type: "WEB_APPLICATION",
      productionUrl: "https://orders.laurelbakery.test",
    },
  });
  await prisma.applicationSite.create({
    data: {
      clientRelationshipId: laurel.id,
      name: "laurelbakery.test",
      type: "WEBSITE",
      productionUrl: "https://laurelbakery.test",
    },
  });
  const orderSystem = await prisma.project.create({
    data: {
      clientRelationshipId: laurel.id,
      applicationSiteId: laurelSite.id,
      name: "Order system",
      status: "IN_PROGRESS",
      summary: "Replace the shared order spreadsheet with a web app.",
      clientFacingDescription:
        "A web app for taking and tracking orders, with pickup times the whole team can see.",
      startDate: d("2026-09-20"),
      targetDate: d("2026-12-06"),
    },
  });
  await prisma.project.create({
    data: {
      clientRelationshipId: laurel.id,
      name: "Website refresh",
      status: "COMPLETED",
      startDate: d("2026-05-01"),
      targetDate: d("2026-06-30"),
    },
  });
  const deposit = await prisma.paymentGate.create({
    data: {
      clientRelationshipId: laurel.id,
      projectId: orderSystem.id,
      label: "Deposit",
      paymentType: "DEPOSIT",
      amount: "3600.00",
      status: "PAID",
      requiredBeforeWork: true,
      dueDate: d("2026-10-04"),
      stripeUrl: "https://invoice.stripe.com/i/visual_deposit",
      paidAt: d("2026-10-04"),
    },
  });
  const m2 = await prisma.paymentGate.create({
    data: {
      clientRelationshipId: laurel.id,
      projectId: orderSystem.id,
      label: "Milestone 2",
      paymentType: "MILESTONE_PAYMENT",
      amount: "2400.00",
      status: "ATTACHED",
      dueDate: d("2026-11-22"),
      stripeUrl: "https://invoice.stripe.com/i/visual_m2",
      createdAt: d("2026-11-08"),
      firstRequestedAt: d("2026-11-08"),
    },
  });
  await prisma.paymentGate.create({
    data: {
      clientRelationshipId: laurel.id,
      projectId: orderSystem.id,
      label: "Launch",
      paymentType: "MILESTONE_PAYMENT",
      amount: "2000.00",
      status: "PENDING",
    },
  });
  const milestones = [
    ["Discovery", "APPROVED", "2026-10-02", null],
    ["Data model", "APPROVED", "2026-10-28", deposit.id],
    ["Order dashboard", "READY_FOR_REVIEW", "2026-11-20", m2.id],
    ["Launch", "PLANNED", "2026-12-06", null],
  ] as const;
  for (const [index, [title, status, target, dep]] of milestones.entries()) {
    const m = await prisma.milestone.create({
      data: {
        clientRelationshipId: laurel.id,
        projectId: orderSystem.id,
        number: index + 1,
        title,
        status,
        targetDate: d(target),
        approvalRequired: true,
        paymentDependencyId: dep,
        clientFacingUpdate:
          title === "Order dashboard"
            ? "The dashboard shows every open order with its pickup time. Try it with this week's orders."
            : null,
        updatedAt: status === "READY_FOR_REVIEW" ? d("2026-11-13") : d(target),
        readyForReviewAt: status === "READY_FOR_REVIEW" ? daysAgo(5) : null,
      },
    });
    if (status === "APPROVED") {
      await prisma.milestoneApproval.create({
        data: {
          milestoneId: m.id,
          clientRelationshipId: laurel.id,
          actorClerkUserId: "user_visual_client",
          actorName: "Sam Ridley",
          action: "APPROVED",
          createdAt: d(target),
        },
      });
    }
    if (title === "Order dashboard") {
      await prisma.deliverable.create({
        data: {
          clientRelationshipId: laurel.id,
          projectId: orderSystem.id,
          milestoneId: m.id,
          label: "Order dashboard preview",
          url: "https://preview.laurelbakery.test/orders",
        },
      });
    }
  }
  await prisma.subscriptionReference.createMany({
    data: [
      {
        clientRelationshipId: laurel.id,
        applicationSiteId: laurelSite.id,
        serviceType: "HOSTING",
        status: "ACTIVE",
        currentPeriodEndsAt: d("2026-12-01"),
        amountCents: 4500,
        billingInterval: "MONTH",
        stripeSubscriptionId: "sub_visual_hosting",
      },
      {
        clientRelationshipId: laurel.id,
        applicationSiteId: laurelSite.id,
        serviceType: "MAINTENANCE",
        status: "PAST_DUE",
        currentPeriodEndsAt: d("2026-11-01"),
        amountCents: 12000,
        billingInterval: "MONTH",
        stripeSubscriptionId: "sub_visual_maintenance",
      },
    ],
  });

  // Template plus Laurel's signed agreement.
  const templateSnapshot = {
    blocks: [
      { id: "b1", type: "heading", order: 0, content: "Web Application Build Agreement" },
      { id: "b2", type: "paragraph", order: 1, content: "This agreement is between Destin L Mincy and {{clientLegalName}} for the project described below." },
      {
        id: "b3",
        type: "feeSchedule",
        order: 2,
        content: "Fee schedule",
        // Typed amounts (integer cents plus currency): the editor and the
        // PDF total them.
        data: {
          kind: "feeSchedule",
          currency: "USD",
          items: [
            { label: "Deposit", dueOn: "On signing", amountCents: 360000 },
            { label: "Milestone 2", dueOn: "On approval of milestone 2", amountCents: 240000 },
          ],
        },
      },
      { id: "b4", type: "signature", order: 3, content: "Signatures" },
    ],
    variables: [
      { key: "clientLegalName", label: "Client legal name", required: true },
    ],
  };
  const template = await prisma.contractTemplate.create({
    data: {
      name: "Project agreement",
      status: "PUBLISHED",
      versions: {
        create: [
          {
            versionNumber: 2,
            publishedAt: d("2026-09-15"),
            snapshot: templateSnapshot,
          },
        ],
      },
    },
    include: { versions: true },
  });
  const agreement = await prisma.contract.create({
    data: {
      clientRelationshipId: laurel.id,
      projectId: orderSystem.id,
      contractTemplateVersionId: template.versions[0].id,
      title: "Order system agreement",
      fieldValues: { projectName: "Order system" },
      status: "COMPLETE",
      clientSignedAt: d("2026-10-02"),
      completedAt: d("2026-10-03"),
      signerEmail: "sam@laurelbakery.test",
      docusignEnvelopeId: "env-visual-laurel",
      docusignStatus: "completed",
      s3Key: "contracts/visual/generated.pdf",
      s3Bucket: "visual",
      signedS3Key: "contracts/visual/signed.pdf",
      signedS3Bucket: "visual",
      createdAt: d("2026-09-28"),
      updatedAt: d("2026-10-03"),
    },
  });

  // A20, A21: the order system payments belong to its signed agreement.
  await prisma.paymentGate.updateMany({
    where: { id: { in: [deposit.id, m2.id] } },
    data: { contractId: agreement.id },
  });

  // P06: an addendum out for Sam’s signature. P07: the refresh paid in full.
  await prisma.contract.create({
    data: {
      clientRelationshipId: laurel.id,
      contractTemplateVersionId: template.versions[0].id,
      title: "Hosting and care addendum",
      fieldValues: { projectName: "Hosting and care addendum" },
      status: "SENT_FOR_SIGNING",
      signerEmail: "sam@laurelbakery.test",
      docusignEnvelopeId: "env-visual-addendum",
      docusignStatus: "sent",
      sentAt: daysAgo(6),
      s3Key: "contracts/visual/addendum.pdf",
      s3Bucket: "visual",
      createdAt: d("2026-11-16"),
    },
  });
  const refresh = await prisma.project.findFirstOrThrow({ where: { clientRelationshipId: laurel.id, name: "Website refresh" } });
  await prisma.paymentGate.create({
    data: {
      clientRelationshipId: laurel.id,
      projectId: refresh.id,
      label: "Full payment",
      paymentType: "FULL_UPFRONT",
      amount: "1800.00",
      status: "PAID",
      requiredBeforeWork: true,
      dueDate: d("2026-03-14"),
      stripeUrl: "https://buy.stripe.com/visual_full",
      paidAt: d("2026-03-14"),
    },
  });

  // A18: a template still in draft, for the editor board. "startDate" is
  // defined but never used, so the board's "Can’t publish yet" notice shows.
  await prisma.contractTemplate.create({
    data: {
      name: "Care plan",
      status: "DRAFT",
      versions: {
        create: [
          {
            versionNumber: 1,
            snapshot: {
              ...templateSnapshot,
              variables: [
                ...templateSnapshot.variables,
                { key: "startDate", label: "Start date", required: false },
              ],
            },
          },
        ],
      },
    },
  });

  // ── The rest of the pipeline (A01, A02) ─────────────────────────────────
  const foothills = await relationship("Foothills Dental", "AWAITING_PAYMENT", ["Ana Ruiz", "ana@foothillsdental.test"], "2026-11-06");
  const fhProject = await prisma.project.create({
    data: { clientRelationshipId: foothills.id, name: "Intake form", status: "PLANNED", targetDate: d("2026-12-15") },
  });
  await prisma.paymentGate.create({
    data: {
      clientRelationshipId: foothills.id,
      projectId: fhProject.id,
      label: "Deposit",
      paymentType: "DEPOSIT",
      amount: "1800.00",
      status: "ATTACHED",
      requiredBeforeWork: true,
      dueDate: d("2026-11-16"),
      stripeUrl: "https://invoice.stripe.com/i/visual_fh",
      createdAt: d("2026-11-09"),
      firstRequestedAt: daysAgo(9),
      reminderCount: 2,
      lastReminderAt: daysAgo(3),
    },
  });
  await prisma.milestone.create({
    data: { clientRelationshipId: foothills.id, projectId: fhProject.id, number: 1, title: "Intake form", status: "IN_PROGRESS", targetDate: d("2026-11-20") },
  });

  const tall = await relationship("Tall Timber Outfitters", "CONTRACTED", ["Lee Park", "lee@talltimber.test"], "2026-11-11");
  await prisma.contract.create({
    data: {
      clientRelationshipId: tall.id,
      contractTemplateVersionId: template.versions[0].id,
      title: "Shop setup agreement",
      fieldValues: { projectName: "Online store" },
      status: "SENT_FOR_SIGNING",
      signerEmail: "lee@talltimber.test",
      docusignEnvelopeId: "env-visual-tall",
      docusignStatus: "sent",
      sentAt: daysAgo(4),
      reminderCount: 1,
      lastReminderAt: new Date(NOW),
      s3Key: "contracts/visual/tall.pdf",
      s3Bucket: "visual",
      createdAt: d("2026-11-14"),
    },
  });
  await relationship("Hollow Pine Florist", "CONTRACTED", ["Mae Holt", "mae@hollowpine.test"], "2026-11-12");
  await relationship("Ridgeview Hardware", "PROPOSAL", ["Cal Ford", "cal@ridgeview.test"], "2026-11-11");
  await relationship("Smoky Bend Coffee", "DISCOVERY", ["Ivy Lane", "ivy@smokybend.test"], "2026-11-10");
  await relationship("Maple Row Dentistry", "LEAD", ["Dr. Lin", "lin@maplerow.test"], "2026-11-09");
  await relationship("The Corner Salon", "COMPLETED", ["Rae Cole", "rae@cornersalon.test"], "2025-09-25");

  // A01 Signals: a recent verified webhook and one unresolved archive failure.
  await prisma.integrationEvent.create({
    data: { source: "DOCUSIGN_WEBHOOK", ok: true, createdAt: new Date(Date.now() - 2 * 3600 * 1000) },
  });
  const tallContract = await prisma.contract.findFirstOrThrow({ where: { clientRelationshipId: tall.id } });
  await prisma.integrationEvent.create({
    data: { source: "CONTRACT_PDF_ARCHIVE", ok: false, contractId: tallContract.id, detail: "visual seed" },
  });

  console.log("visual seed: done");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
