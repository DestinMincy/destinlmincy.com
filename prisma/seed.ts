import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { PrismaClient } from "../lib/generated/prisma/client";
import { requireLocalDatabaseUrl } from "./local-database";

// Demo data only: this script deletes and re-creates the "dlm-demo"
// relationship, so it never runs in production or against a remote database.
if (process.env.NODE_ENV === "production") {
  throw new Error("prisma/seed.ts: refusing to run with NODE_ENV=production.");
}
const databaseUrl = requireLocalDatabaseUrl(process.env.DATABASE_URL, "prisma/seed.ts");

const pool = new Pool({
  connectionString: databaseUrl.toString(),
});
pool.on("error", (error) => {
  console.error("Unexpected error on idle Postgres client", error);
});
const adapter = new PrismaPg(pool, {
  disposeExternalPool: true,
});
const prisma = new PrismaClient({ adapter }).$extends({});

async function main() {
  await prisma.clientRelationship.deleteMany({
    where: {
      slug: "dlm-demo",
    },
  });

  const relationship = await prisma.clientRelationship.create({
    data: {
      lifecycle: "ACTIVE",
      name: "DLM Demo Relationship",
      slug: "dlm-demo",
      legalName: "DLM Demo Relationship LLC",
      primaryContactName: "Example Client",
      primaryContactEmail: "client@example.test",
      primaryContactPhone: "555-0100",
      summary: "Local seed relationship for Unit 02 database verification.",
    },
  });

  const user = await prisma.clientUser.create({
    data: {
      clientRelationshipId: relationship.id,
      clerkUserId: "user_unit02_demo",
      email: "client@example.test",
      name: "Example Client",
      status: "ACTIVE",
    },
  });

  const removedUser = await prisma.clientUser.create({
    data: {
      clientRelationshipId: relationship.id,
      clerkUserId: "user_unit04_removed_demo",
      email: "former-client@example.test",
      name: "Former Client Contact",
      status: "REMOVED",
    },
  });

  const application = await prisma.applicationSite.create({
    data: {
      clientRelationshipId: relationship.id,
      name: "destinlmincy.com",
      type: "WEBSITE",
      status: "ACTIVE",
      productionUrl: "https://destinlmincy.com",
      stagingUrl: "https://staging.destinlmincy.com",
      repositoryUrl: "https://github.com/DestinMincy/destinlmincy.com",
      notes: "Primary agency site and client relationship OS.",
    },
  });

  const project = await prisma.project.create({
    data: {
      applicationSiteId: application.id,
      clientRelationshipId: relationship.id,
      name: "Next.js Relationship OS Foundation",
      status: "IN_PROGRESS",
      summary: "Seed project proving the app/site and project shell.",
      clientFacingDescription:
        "Rebuilding the public site and adding secure client operations.",
      createsNewAsset: false,
      startDate: new Date("2026-06-15T00:00:00.000Z"),
      targetDate: new Date("2026-09-30T00:00:00.000Z"),
    },
  });

  // Templates are global (Unit 17): no relationship on the template.
  const template = await prisma.contractTemplate.create({
    data: {
      name: "Seed Services Agreement",
      status: "DRAFT",
      versions: {
        create: {
          versionNumber: 1,
          snapshot: {
            blocks: [],
            note: "Shell only. Unit 06 owns contract template behavior.",
          },
        },
      },
    },
  });

  const paymentGate = await prisma.paymentGate.create({
    data: {
      clientRelationshipId: relationship.id,
      label: "Seed upfront project payment",
      projectId: project.id,
    },
  });

  const subscription = await prisma.subscriptionReference.create({
    data: {
      applicationSiteId: application.id,
      clientRelationshipId: relationship.id,
      // Unit 18: billed through Stripe once the client sets up payment.
      status: "AWAITING_PAYMENT",
      amountCents: 4500,
      billingInterval: "MONTH",
      serviceType: "HOSTING",
    },
  });

  const milestone = await prisma.milestone.create({
    data: {
      clientRelationshipId: relationship.id,
      projectId: project.id,
      number: 1,
      title: "Foundation verified",
    },
  });

  const deliverable = await prisma.deliverable.create({
    data: {
      clientRelationshipId: relationship.id,
      label: "Seed project link",
      milestoneId: milestone.id,
      projectId: project.id,
      url: "https://destinlmincy.com",
    },
  });

  console.log(
    JSON.stringify(
      {
        applicationSiteId: application.id,
        clientRelationshipId: relationship.id,
        clientUserId: user.id,
        removedClientUserId: removedUser.id,
        contractTemplateId: template.id,
        deliverableId: deliverable.id,
        milestoneId: milestone.id,
        paymentGateId: paymentGate.id,
        projectId: project.id,
        subscriptionReferenceId: subscription.id,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
