import "dotenv/config";

import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";

import { mockPackage, neutraliseServerOnly } from "@/__tests__/helpers/mock-package";
import { prisma } from "@/lib/db/client";
import { EMPTY_PAYMENT_GATE_FORM_VALUES } from "@/lib/payment-gates/types";

/**
 * Payment gates against a real database: the paid date, the contract link
 * and its relationship-scoped foreign key, delete and its refusals, and the
 * milestone dependency guard. Only auth, revalidation and redirect are
 * stubbed.
 */

const revalidatePath = mock.fn<(path: string) => void>();
neutraliseServerOnly();
mockPackage("@/lib/auth/require-admin", { getAdminUser: async () => ({ id: "admin" }) });
mockPackage("next/cache", { revalidatePath });
mockPackage("next/navigation", {
  redirect: (url: string) => {
    throw Object.assign(new Error("REDIRECT"), { url });
  },
});

type Actions = typeof import("./actions");
type Queries = typeof import("./queries");
type Portal = typeof import("@/lib/portal/queries");
type Lists = typeof import("@/lib/admin/lists");
type Today = typeof import("@/lib/admin/today");
let actions: Actions;
let queries: Queries;
let portal: Portal;
let lists: Lists;
let today: Today;

const slugPrefix = `itest-payment-gates-${Date.now()}`;
const IDLE = {
  status: "idle" as const,
  values: EMPTY_PAYMENT_GATE_FORM_VALUES,
  errors: {},
};

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

/** Runs an action that ends in a redirect and asserts that it did. */
async function redirected(run: Promise<unknown>): Promise<void> {
  await assert.rejects(run, /REDIRECT/);
}

before(async () => {
  actions = await import("./actions");
  queries = await import("./queries");
  portal = await import("@/lib/portal/queries");
  lists = await import("@/lib/admin/lists");
  today = await import("@/lib/admin/today");
});

after(async () => {
  await prisma.clientRelationship.deleteMany({
    where: { slug: { startsWith: slugPrefix } },
  });
  await prisma.contractTemplate.deleteMany({
    where: { name: { startsWith: slugPrefix } },
  });
  await prisma.$disconnect();
});

async function fixture(suffix: string) {
  const relationship = await prisma.clientRelationship.create({
    data: { name: `Gates ${suffix}`, slug: `${slugPrefix}-${suffix}` },
  });
  const [projectA, projectB] = await Promise.all([
    prisma.project.create({
      data: { clientRelationshipId: relationship.id, name: "Project A" },
    }),
    prisma.project.create({
      data: { clientRelationshipId: relationship.id, name: "Project B" },
    }),
  ]);
  const template = await prisma.contractTemplate.create({
    data: {
      name: `${slugPrefix}-${suffix}`,
      status: "PUBLISHED",
      versions: { create: [{ versionNumber: 2, publishedAt: new Date() }] },
    },
    include: { versions: true },
  });
  const contract = await prisma.contract.create({
    data: {
      clientRelationshipId: relationship.id,
      contractTemplateVersionId: template.versions[0].id,
      title: `${suffix} agreement`,
      status: "COMPLETE",
    },
  });
  return { relationship, projectA, projectB, template, contract };
}

async function onlyGate(clientRelationshipId: string) {
  const gates = await prisma.paymentGate.findMany({ where: { clientRelationshipId } });
  assert.equal(gates.length, 1);
  return gates[0];
}

test("paidAt is stamped on PAID, survives later edits, and clears on leaving PAID", async () => {
  const { relationship } = await fixture("paid");
  const rel = relationship.id;

  await redirected(
    actions.createPaymentGateAction(rel, IDLE, form({ label: "Deposit", status: "PENDING" })),
  );
  const created = await onlyGate(rel);
  assert.equal(created.paidAt, null);
  assert.equal(created.contractId, null);

  const before = Date.now();
  const marked = await actions.updatePaymentGateStatusAction(
    rel,
    created.id,
    { status: "idle" },
    form({ status: "PAID" }),
  );
  assert.equal(marked.status, "idle");
  const paid = await onlyGate(rel);
  assert.ok(paid.paidAt && paid.paidAt.getTime() >= before - 1000);

  // A later edit moves updatedAt, not the paid date.
  await redirected(
    actions.updatePaymentGateAction(
      rel,
      created.id,
      IDLE,
      form({ label: "Deposit (renamed)", status: "PAID", amount: "100.00" }),
    ),
  );
  const edited = await onlyGate(rel);
  assert.equal(edited.label, "Deposit (renamed)");
  assert.equal(edited.paidAt?.getTime(), paid.paidAt.getTime());

  const rows = await portal.listPortalPaymentRows(rel);
  assert.equal(rows[0].paidAt?.getTime(), paid.paidAt.getTime());
  const overview = await portal.getPortalOverview(rel);
  assert.equal(overview.gates[0].paidAt?.getTime(), paid.paidAt.getTime());

  // Paid this month (A26 and Today) reads paidAt.
  const now = new Date();
  const { totals } = await lists.listAllPayments(now);
  assert.ok(totals.paidThisMonth, "the paid gate counts toward this month");
  const todayData = await today.getTodayData(now);
  assert.equal(todayData.money.paidThisMonth, totals.paidThisMonth);

  await redirected(
    actions.updatePaymentGateAction(
      rel,
      created.id,
      IDLE,
      form({ label: "Deposit (renamed)", status: "PENDING" }),
    ),
  );
  assert.equal((await onlyGate(rel)).paidAt, null);
});

test("a gate attaches only to a contract in its own relationship", async () => {
  const mine = await fixture("contract");
  const other = await fixture("contract-other");
  const rel = mine.relationship.id;

  const refused = await actions.createPaymentGateAction(
    rel,
    IDLE,
    form({ label: "Deposit", status: "PENDING", contractId: other.contract.id }),
  );
  assert.equal(refused.status, "error");
  assert.ok(refused.errors.contractId);
  assert.equal(await prisma.paymentGate.count({ where: { clientRelationshipId: rel } }), 0);

  await redirected(
    actions.createPaymentGateAction(
      rel,
      IDLE,
      form({
        label: "Deposit",
        status: "PENDING",
        contractId: mine.contract.id,
        projectId: mine.projectA.id,
      }),
    ),
  );
  const gate = await onlyGate(rel);
  assert.equal(gate.contractId, mine.contract.id);
  assert.equal(gate.projectId, mine.projectA.id, "the project scope stays");

  // The compound foreign key backs the same rule below the application.
  await assert.rejects(
    prisma.paymentGate.update({
      where: { id: gate.id },
      data: { contractId: other.contract.id },
    }),
  );

  const listed = await queries.listPaymentGates(rel);
  assert.ok(listed[0].contract);
  assert.equal(queries.contractName(listed[0].contract), mine.contract.title);

  const options = await queries.listContractOptions(rel);
  assert.deepEqual(options, [{ id: mine.contract.id, name: mine.contract.title }]);

  // A voided contract drops out of the options unless the gate already uses it.
  await prisma.contract.update({ where: { id: mine.contract.id }, data: { status: "VOIDED" } });
  assert.deepEqual(await queries.listContractOptions(rel), []);
  assert.equal((await queries.listContractOptions(rel, mine.contract.id)).length, 1);

  // Clearing the field detaches the contract.
  await redirected(
    actions.updatePaymentGateAction(
      rel,
      gate.id,
      IDLE,
      form({ label: "Deposit", status: "PENDING", projectId: mine.projectA.id }),
    ),
  );
  assert.equal((await onlyGate(rel)).contractId, null);
});

test("deleting a relationship still cascades through a contract-attached gate", async () => {
  const { relationship, contract, projectA } = await fixture("cascade");
  await prisma.paymentGate.create({
    data: {
      clientRelationshipId: relationship.id,
      projectId: projectA.id,
      contractId: contract.id,
      label: "Deposit",
    },
  });
  await prisma.clientRelationship.delete({ where: { id: relationship.id } });
  assert.equal(
    await prisma.paymentGate.count({ where: { clientRelationshipId: relationship.id } }),
    0,
  );
});

test("delete refuses a PAID gate and a gate a milestone depends on, else deletes", async () => {
  const mine = await fixture("delete");
  const other = await fixture("delete-other");
  const rel = mine.relationship.id;
  const [paid, depended, free] = await Promise.all([
    prisma.paymentGate.create({
      data: { clientRelationshipId: rel, label: "Paid", status: "PAID", paidAt: new Date() },
    }),
    prisma.paymentGate.create({
      data: { clientRelationshipId: rel, projectId: mine.projectA.id, label: "Depended" },
    }),
    prisma.paymentGate.create({
      data: {
        clientRelationshipId: rel,
        label: "Free",
        status: "ATTACHED",
        stripeUrl: "https://invoice.stripe.com/i/itest",
        contractId: mine.contract.id,
      },
    }),
  ]);
  const milestone = await prisma.milestone.create({
    data: {
      clientRelationshipId: rel,
      projectId: mine.projectA.id,
      number: 1,
      title: "Discovery",
      paymentDependencyId: depended.id,
    },
  });

  const paidResult = await actions.deletePaymentGateAction(rel, paid.id, {}, new FormData());
  assert.equal(paidResult.error, "A paid payment can’t be deleted.");

  const dependedResult = await actions.deletePaymentGateAction(
    rel,
    depended.id,
    {},
    new FormData(),
  );
  assert.equal(
    dependedResult.error,
    "A milestone depends on this payment. Remove that dependency first.",
  );

  // Scoped to the relationship: another relationship's id finds nothing.
  const crossed = await actions.deletePaymentGateAction(
    other.relationship.id,
    free.id,
    {},
    new FormData(),
  );
  assert.match(crossed.error ?? "", /no longer exists/);
  assert.equal(await prisma.paymentGate.count({ where: { clientRelationshipId: rel } }), 3);

  await redirected(actions.deletePaymentGateAction(rel, free.id, {}, new FormData()));
  assert.equal(await prisma.paymentGate.findUnique({ where: { id: free.id } }), null);
  assert.ok(
    await prisma.contract.findUnique({ where: { id: mine.contract.id } }),
    "the attached contract is untouched",
  );

  // Once the dependency is removed the gate can go.
  await prisma.milestone.update({
    where: { id: milestone.id },
    data: { paymentDependencyId: null },
  });
  await redirected(actions.deletePaymentGateAction(rel, depended.id, {}, new FormData()));
  assert.equal(await prisma.paymentGate.count({ where: { clientRelationshipId: rel } }), 1);
});

test("a gate a milestone depends on cannot move to another project", async () => {
  const { relationship, projectA, projectB } = await fixture("dependency");
  const rel = relationship.id;
  const gate = await prisma.paymentGate.create({
    data: { clientRelationshipId: rel, projectId: projectA.id, label: "Milestone 2" },
  });
  await prisma.milestone.create({
    data: {
      clientRelationshipId: rel,
      projectId: projectA.id,
      number: 1,
      title: "Data model",
      paymentDependencyId: gate.id,
    },
  });

  const moved = await actions.updatePaymentGateAction(
    rel,
    gate.id,
    IDLE,
    form({ label: "Milestone 2", status: "PENDING", projectId: projectB.id }),
  );
  assert.equal(moved.status, "error");
  assert.equal(
    moved.errors.projectId,
    "A milestone depends on this payment. Keep it on that milestone’s project.",
  );
  assert.equal((await onlyGate(rel)).projectId, projectA.id);

  // Other edits, and dropping the project, keep the dependency in scope.
  await redirected(
    actions.updatePaymentGateAction(
      rel,
      gate.id,
      IDLE,
      form({ label: "Milestone 2 (renamed)", status: "PENDING", projectId: projectA.id }),
    ),
  );
  await redirected(
    actions.updatePaymentGateAction(
      rel,
      gate.id,
      IDLE,
      form({ label: "Milestone 2 (renamed)", status: "PENDING" }),
    ),
  );
  const updated = await onlyGate(rel);
  assert.equal(updated.label, "Milestone 2 (renamed)");
  assert.equal(updated.projectId, null);

  // From no project it may only land on the dependent milestone's project.
  const wrong = await actions.updatePaymentGateAction(
    rel,
    gate.id,
    IDLE,
    form({ label: "Milestone 2 (renamed)", status: "PENDING", projectId: projectB.id }),
  );
  assert.equal(wrong.status, "error");
  await redirected(
    actions.updatePaymentGateAction(
      rel,
      gate.id,
      IDLE,
      form({ label: "Milestone 2 (renamed)", status: "PENDING", projectId: projectA.id }),
    ),
  );
  assert.equal((await onlyGate(rel)).projectId, projectA.id);
});

test("due today is neither overdue nor dropped from this week in the New York evening", async () => {
  const { relationship, projectA } = await fixture("evening");
  const rel = relationship.id;
  const dueDay = new Date("2026-07-15T00:00:00.000Z");
  const gate = await prisma.paymentGate.create({
    data: {
      clientRelationshipId: rel,
      label: "Due today",
      status: "ATTACHED",
      stripeUrl: "https://invoice.stripe.com/i/itest-evening",
      amount: "10.00",
      dueDate: dueDay,
    },
  });
  const milestone = await prisma.milestone.create({
    data: {
      clientRelationshipId: rel,
      projectId: projectA.id,
      number: 1,
      title: "Due today",
      status: "IN_PROGRESS",
      targetDate: dueDay,
    },
  });

  // 9:00 p.m. Eastern on Jul 15: UTC is already Jul 16.
  const evening = new Date("2026-07-16T01:00:00.000Z");
  const eveningRow = (await lists.listAllPayments(evening)).rows.find((r) => r.id === gate.id);
  assert.equal(eveningRow?.overdue, false);
  const eveningToday = await today.getTodayData(evening);
  assert.ok(eveningToday.dueThisWeek.some((m) => m.id === milestone.id));
  const eveningStep = eveningToday.waitingOnClients.find(
    (s) => s.kind === "gate-unpaid" && s.gateId === gate.id,
  );
  assert.ok(eveningStep && eveningStep.kind === "gate-unpaid" && !eveningStep.overdue);

  // Just after midnight Eastern the due day is over.
  const nextDay = new Date("2026-07-16T04:01:00.000Z");
  const nextRow = (await lists.listAllPayments(nextDay)).rows.find((r) => r.id === gate.id);
  assert.equal(nextRow?.overdue, true);
  const nextToday = await today.getTodayData(nextDay);
  assert.ok(!nextToday.dueThisWeek.some((m) => m.id === milestone.id));
});
