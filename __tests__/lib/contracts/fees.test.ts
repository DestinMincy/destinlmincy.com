import assert from "node:assert/strict";
import test from "node:test";

import {
  convertLegacyFeeSchedule,
  feeAmountInputValue,
  feeScheduleTotalCents,
  formatFeeAmount,
  isSupportedFeeCurrency,
  legacyFeeScheduleBlocks,
  parseFeeAmountInput,
  upgradeSnapshotFeeSchedules,
} from "@/lib/contracts/fees";
import {
  templatePublishBlockers,
  variableUsage,
} from "@/lib/contracts/publish-checks";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import {
  emptyBlockData,
  isTypedFeeSchedule,
  type LegacyFeeSchedule,
  type TemplateBlock,
  type TemplateSnapshot,
} from "@/lib/contracts/types";

/**
 * Typed fee amounts (Unit 17). The invariants: money is integer cents and
 * totals exactly; the old text shape keeps parsing untouched; a conversion
 * happens only when it loses nothing.
 */

function feeBlock(data: unknown, id = "f1"): Record<string, unknown> {
  return { id, type: "feeSchedule", content: "Fees", order: 0, data };
}

function legacy(...amounts: string[]): LegacyFeeSchedule {
  return {
    kind: "feeSchedule",
    items: amounts.map((amount, i) => ({ label: `Row ${i + 1}`, amount, dueOn: "On signing" })),
  };
}

// ── Money ────────────────────────────────────────────────────────────────────

test("amount input is read as integer cents without float rounding", () => {
  assert.equal(parseFeeAmountInput("3600"), 360000);
  assert.equal(parseFeeAmountInput("3600.5"), 360050);
  assert.equal(parseFeeAmountInput("$3,600.00"), 360000);
  assert.equal(parseFeeAmountInput(" 0.07 "), 7);
  // 1.15 * 100 is 114.99999999999999 in floating point.
  assert.equal(parseFeeAmountInput("1.15"), 115);
  assert.equal(parseFeeAmountInput("0"), 0);
});

test("anything that is not a plain amount is refused", () => {
  for (const bad of ["", "abc", "{{depositAmount}}", "-5", "1.234", "1e3", "12 dollars", "1.2.3"]) {
    assert.equal(parseFeeAmountInput(bad), null, bad);
  }
});

test("amounts format as currency and total exactly", () => {
  assert.equal(formatFeeAmount(360000, "USD"), "$3,600.00");
  assert.equal(feeAmountInputValue(360050), "3600.50");
  assert.equal(
    feeScheduleTotalCents([{ amountCents: 10 }, { amountCents: 20 }, { amountCents: 30 }]),
    60,
  );
  assert.equal(feeScheduleTotalCents([]), 0);
});

test("only two-decimal ISO currencies are supported", () => {
  assert.equal(isSupportedFeeCurrency("USD"), true);
  assert.equal(isSupportedFeeCurrency("EUR"), true);
  // Cents would mis-scale a currency with no minor unit.
  assert.equal(isSupportedFeeCurrency("JPY"), false);
  assert.equal(isSupportedFeeCurrency("usd"), false);
  assert.equal(isSupportedFeeCurrency("DOLLARS"), false);
  assert.equal(isSupportedFeeCurrency(undefined), false);
});

// ── Validation: both shapes ──────────────────────────────────────────────────

test("a new fee schedule block is the typed shape", () => {
  const data = emptyBlockData("feeSchedule");
  assert.deepEqual(data, {
    kind: "feeSchedule",
    currency: "USD",
    items: [{ label: "", amountCents: 0, dueOn: "" }],
  });
});

test("a typed fee schedule parses to integer cents plus currency", () => {
  const parsed = parseTemplateSnapshot({
    blocks: [
      feeBlock({
        kind: "feeSchedule",
        currency: "USD",
        items: [{ label: "Deposit", amountCents: 360000, dueOn: "On signing", extra: 1 }],
      }),
    ],
    variables: [],
  });

  assert.ok(parsed.ok);
  assert.deepEqual(parsed.snapshot.blocks[0]?.data, {
    kind: "feeSchedule",
    currency: "USD",
    items: [{ label: "Deposit", amountCents: 360000, dueOn: "On signing" }],
  });
});

test("the old text shape still parses exactly as stored", () => {
  const stored = {
    kind: "feeSchedule",
    items: [{ label: "Deposit", amount: "{{depositAmount}}", dueOn: "On signing" }],
  };
  const parsed = parseTemplateSnapshot({ blocks: [feeBlock(stored)], variables: [] });

  assert.ok(parsed.ok);
  assert.deepEqual(parsed.snapshot.blocks[0]?.data, stored);
  const data = parsed.snapshot.blocks[0]?.data;
  assert.ok(data?.kind === "feeSchedule" && !isTypedFeeSchedule(data));
});

test("a typed amount must be a whole, non-negative number of cents", () => {
  for (const amountCents of ["3600", 12.5, -1, Number.NaN, null, "{{depositAmount}}", 1e15]) {
    const parsed = parseTemplateSnapshot({
      blocks: [
        feeBlock({
          kind: "feeSchedule",
          currency: "USD",
          items: [{ label: "Deposit", amountCents, dueOn: "" }],
        }),
      ],
      variables: [],
    });
    assert.equal(parsed.ok, false, String(amountCents));
    assert.ok(!parsed.ok);
    assert.equal(
      parsed.error,
      "Block 1 fee row 1 amount must be a number, such as 3600.00.",
    );
  }
});

test("a typed fee schedule needs a supported currency", () => {
  for (const currency of ["usd", "JPY", "", 840, null]) {
    const parsed = parseTemplateSnapshot({
      blocks: [feeBlock({ kind: "feeSchedule", currency, items: [] })],
      variables: [],
    });
    assert.ok(!parsed.ok, String(currency));
    assert.equal(
      parsed.error,
      "Block 1 fee schedule currency must be a three-letter code such as USD.",
    );
  }
});

// ── Conversion: lossless or not at all ───────────────────────────────────────

test("plain numbers convert losslessly", () => {
  assert.deepEqual(convertLegacyFeeSchedule(legacy("3600", "2400.5", "0.07")), {
    kind: "feeSchedule",
    currency: "USD",
    items: [
      { label: "Row 1", amountCents: 360000, dueOn: "On signing" },
      { label: "Row 2", amountCents: 240050, dueOn: "On signing" },
      { label: "Row 3", amountCents: 7, dueOn: "On signing" },
    ],
  });
  assert.deepEqual(convertLegacyFeeSchedule(legacy()), {
    kind: "feeSchedule",
    currency: "USD",
    items: [],
  });
});

test("a schedule with any amount that is not a plain number is left alone", () => {
  for (const amount of ["{{depositAmount}}", "$3,600.00", "3,600", "", "TBD", "3600 USD", "1.234"]) {
    assert.equal(convertLegacyFeeSchedule(legacy("100", amount)), null, amount);
  }
});

test("upgrading a snapshot converts what it can and keeps the rest as stored", () => {
  const convertible = legacy("100");
  const variable = legacy("{{depositAmount}}");
  const snapshot: TemplateSnapshot = {
    blocks: [
      { id: "a", type: "feeSchedule", content: "", order: 0, data: convertible },
      { id: "b", type: "feeSchedule", content: "", order: 1, data: variable },
      { id: "c", type: "paragraph", content: "Text", order: 2 },
    ],
    variables: [],
  };

  const upgraded = upgradeSnapshotFeeSchedules(snapshot);

  assert.deepEqual(upgraded.blocks[0]?.data, {
    kind: "feeSchedule",
    currency: "USD",
    items: [{ label: "Row 1", amountCents: 10000, dueOn: "On signing" }],
  });
  assert.equal(upgraded.blocks[1]?.data, variable, "kept as stored");
  assert.deepEqual(legacyFeeScheduleBlocks(upgraded), [2]);
  // The source snapshot (a published version) is never mutated.
  assert.equal(snapshot.blocks[0]?.data, convertible);
});

// ── Publish checks (A18 "Can’t publish yet") ─────────────────────────────────

const BLOCKS: TemplateBlock[] = [
  { id: "p", type: "paragraph", content: "Between us and {{clientLegalName}}.", order: 0 },
  { id: "v", type: "variable", content: "clientLegalName", order: 1 },
  {
    id: "f",
    type: "feeSchedule",
    content: "",
    order: 2,
    data: {
      kind: "feeSchedule",
      currency: "USD",
      items: [{ label: "Deposit for {{projectName}}", amountCents: 100, dueOn: "On signing" }],
    },
  },
];

test("variable usage counts every {{key}} and every Variable block", () => {
  const usage = variableUsage(BLOCKS);
  assert.equal(usage.get("clientLegalName"), 2);
  assert.equal(usage.get("projectName"), 1);
  assert.equal(usage.get("startDate"), undefined);
});

test("a clean draft has nothing blocking it", () => {
  assert.deepEqual(
    templatePublishBlockers({
      blocks: BLOCKS,
      variables: [
        { key: "clientLegalName", label: "Client legal name", required: true },
        { key: "projectName", label: "Project", required: false },
      ],
    }),
    [],
  );
});

test("an unused variable blocks publishing, in the board's words", () => {
  assert.deepEqual(
    templatePublishBlockers({
      blocks: BLOCKS,
      variables: [
        { key: "clientLegalName", label: "Client legal name", required: true },
        { key: "projectName", label: "Project", required: false },
        { key: "startDate", label: "Start date", required: false },
      ],
    }),
    ["“startDate” is defined but never used. Use it or remove it."],
  );
});

test("a used but undefined variable, an empty draft and text amounts each block publishing", () => {
  assert.deepEqual(templatePublishBlockers({ blocks: [], variables: [] }), [
    "Add at least one block.",
  ]);
  assert.deepEqual(
    templatePublishBlockers({
      blocks: [{ id: "p", type: "paragraph", content: "Hello {{who}}", order: 0 }],
      variables: [],
    }),
    ["“who” is used but not defined. Add it or remove it."],
  );
  assert.deepEqual(
    templatePublishBlockers({
      blocks: [
        { id: "p", type: "paragraph", content: "Terms", order: 0 },
        { id: "f", type: "feeSchedule", content: "", order: 1, data: legacy("TBD") },
      ],
      variables: [],
    }),
    ["The fee schedule in block 2 has text amounts. Enter each amount as a number."],
  );
});
