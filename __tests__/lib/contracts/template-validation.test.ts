import assert from "node:assert/strict";
import test from "node:test";

import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import { BLOCK_LIMITS, BLOCK_TYPE_VALUES } from "@/lib/contracts/types";

test("accepts each of the five text block types and rebuilds known fields only", () => {
  const result = parseTemplateSnapshot({
    blocks: ["heading", "paragraph", "clause", "variable", "signature"].map(
      (type, index) => ({ id: `b${index}`, type, content: type, order: 9, extra: "dropped" }),
    ),
    variables: [{ key: " projectName ", label: "Project", required: true, extra: 1 }],
    extra: "dropped",
  });

  assert.ok(result.ok);
  assert.deepEqual(
    result.snapshot.blocks.map(({ type, order }) => [type, order]),
    [
      ["heading", 0],
      ["paragraph", 1],
      ["clause", 2],
      ["variable", 3],
      ["signature", 4],
    ],
  );
  assert.ok(!("extra" in result.snapshot.blocks[0]!));
  assert.deepEqual(result.snapshot.variables, [
    { key: "projectName", label: "Project", required: true },
  ]);
});

test("rejects input that is not a snapshot object", () => {
  for (const value of [null, "snapshot", [], 42]) {
    assert.equal(parseTemplateSnapshot(value).ok, false);
  }
});

test("rejects a block without string content or an id", () => {
  assert.equal(
    parseTemplateSnapshot({
      blocks: [{ id: "b1", type: "paragraph", content: 5 }],
      variables: [],
    }).ok,
    false,
  );
  assert.equal(
    parseTemplateSnapshot({
      blocks: [{ type: "paragraph", content: "x" }],
      variables: [],
    }).ok,
    false,
  );
});

test("treats keys that differ only by surrounding spaces as duplicates", () => {
  const result = parseTemplateSnapshot({
    blocks: [],
    variables: [
      { key: "po", label: "PO", required: false },
      { key: " po", label: "PO again", required: false },
    ],
  });

  assert.equal(result.ok, false);
});

test("rejects a non-boolean required flag", () => {
  const result = parseTemplateSnapshot({
    blocks: [],
    variables: [{ key: "po", label: "PO", required: "yes" }],
  });

  assert.equal(result.ok, false);
});


// ── Structured blocks (Unit 06: table, fee schedule, milestone list) ─────────

test("the editor offers all eight block types the spec requires", () => {
  assert.deepEqual([...BLOCK_TYPE_VALUES].sort(), [
    "clause",
    "feeSchedule",
    "heading",
    "milestoneList",
    "paragraph",
    "signature",
    "table",
    "variable",
  ]);
});

test("accepts a table block and keeps its columns and rows", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "t1",
        type: "table",
        content: "Scope",
        order: 0,
        data: {
          kind: "table",
          columns: ["Item", "Detail"],
          rows: [
            ["Design", "3 pages"],
            ["Build", "{{buildScope}}"],
          ],
        },
      },
    ],
    variables: [],
  });

  assert.ok(result.ok);
  assert.deepEqual(result.snapshot.blocks[0]!.data, {
    kind: "table",
    columns: ["Item", "Detail"],
    rows: [
      ["Design", "3 pages"],
      ["Build", "{{buildScope}}"],
    ],
  });
});

test("rejects a table row whose cell count does not match the header", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "t1",
        type: "table",
        content: "",
        order: 0,
        data: { kind: "table", columns: ["A", "B"], rows: [["only one"]] },
      },
    ],
    variables: [],
  });

  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.error, /must have 2 cells/);
});

test("rejects a table with no columns", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "t1",
        type: "table",
        content: "",
        order: 0,
        data: { kind: "table", columns: [], rows: [] },
      },
    ],
    variables: [],
  });

  assert.equal(result.ok, false);
});

test("rejects a structured block with no payload at all", () => {
  for (const type of ["table", "feeSchedule", "milestoneList"]) {
    const result = parseTemplateSnapshot({
      blocks: [{ id: "s1", type, content: "", order: 0 }],
      variables: [],
    });
    assert.equal(result.ok, false, `${type} should require a payload`);
  }
});

test("rejects a payload whose kind does not match the block type", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "t1",
        type: "table",
        content: "",
        order: 0,
        data: { kind: "feeSchedule", items: [] },
      },
    ],
    variables: [],
  });

  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.error, /does not match its table type/);
});

test("accepts a fee schedule block and keeps every row field", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "f1",
        type: "feeSchedule",
        content: "Payment schedule",
        order: 0,
        data: {
          kind: "feeSchedule",
          items: [
            { label: "Deposit", amount: "{{depositAmount}}", dueOn: "On signing" },
            { label: "Balance", amount: "$4,000", dueOn: "On delivery" },
          ],
        },
      },
    ],
    variables: [],
  });

  assert.ok(result.ok);
  assert.deepEqual(result.snapshot.blocks[0]!.data, {
    kind: "feeSchedule",
    items: [
      { label: "Deposit", amount: "{{depositAmount}}", dueOn: "On signing" },
      { label: "Balance", amount: "$4,000", dueOn: "On delivery" },
    ],
  });
});

test("rejects a fee schedule row with a non-text amount", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "f1",
        type: "feeSchedule",
        content: "",
        order: 0,
        data: {
          kind: "feeSchedule",
          items: [{ label: "Deposit", amount: 2500, dueOn: "On signing" }],
        },
      },
    ],
    variables: [],
  });

  assert.equal(result.ok, false);
  assert.match(result.ok ? "" : result.error, /amount must be text/);
});

test("accepts a milestone list block and keeps every entry field", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "m1",
        type: "milestoneList",
        content: "Milestones",
        order: 0,
        data: {
          kind: "milestoneList",
          items: [
            {
              title: "Discovery",
              detail: "Requirements signed off",
              targetDate: "2 weeks after kickoff",
            },
          ],
        },
      },
    ],
    variables: [],
  });

  assert.ok(result.ok);
  assert.deepEqual(result.snapshot.blocks[0]!.data, {
    kind: "milestoneList",
    items: [
      {
        title: "Discovery",
        detail: "Requirements signed off",
        targetDate: "2 weeks after kickoff",
      },
    ],
  });
});

test("enforces the structured block size ceilings", () => {
  const tooManyColumns = Array.from(
    { length: BLOCK_LIMITS.tableColumns + 1 },
    (_, i) => `c${i}`,
  );
  assert.equal(
    parseTemplateSnapshot({
      blocks: [
        {
          id: "t1",
          type: "table",
          content: "",
          order: 0,
          data: { kind: "table", columns: tooManyColumns, rows: [] },
        },
      ],
      variables: [],
    }).ok,
    false,
  );

  const tooManyFeeRows = Array.from(
    { length: BLOCK_LIMITS.feeScheduleItems + 1 },
    () => ({ label: "x", amount: "1", dueOn: "now" }),
  );
  assert.equal(
    parseTemplateSnapshot({
      blocks: [
        {
          id: "f1",
          type: "feeSchedule",
          content: "",
          order: 0,
          data: { kind: "feeSchedule", items: tooManyFeeRows },
        },
      ],
      variables: [],
    }).ok,
    false,
  );

  const longCell = "x".repeat(BLOCK_LIMITS.cellLength + 1);
  assert.equal(
    parseTemplateSnapshot({
      blocks: [
        {
          id: "t1",
          type: "table",
          content: "",
          order: 0,
          data: { kind: "table", columns: ["A"], rows: [[longCell]] },
        },
      ],
      variables: [],
    }).ok,
    false,
  );
});

test("a text block cannot smuggle a structured payload through", () => {
  const result = parseTemplateSnapshot({
    blocks: [
      {
        id: "p1",
        type: "paragraph",
        content: "Body",
        order: 0,
        data: { kind: "table", columns: ["A"], rows: [["B"]] },
      },
    ],
    variables: [],
  });

  assert.ok(result.ok);
  // The payload is dropped, so changing a block's type can never leave stale
  // structured content behind.
  assert.equal(result.snapshot.blocks[0]!.data, undefined);
});

test("existing stored blocks without a data field still parse", () => {
  // Templates saved before structured blocks existed have no `data` key.
  const result = parseTemplateSnapshot({
    blocks: [
      { id: "b1", type: "heading", content: "Agreement", order: 0 },
      { id: "b2", type: "paragraph", content: "Terms follow.", order: 1 },
    ],
    variables: [{ key: "clientName", label: "Client", required: true }],
  });

  assert.ok(result.ok);
  assert.equal(result.snapshot.blocks.length, 2);
  assert.equal(result.snapshot.blocks[0]!.data, undefined);
});

test("reads a draft stored before the editor existed, with no variables list, as empty", () => {
  // The Unit 06 shell stored `{ note, blocks: [] }`; the edit page crashed on it.
  const result = parseTemplateSnapshot({ note: "Shell only.", blocks: [] });

  assert.ok(result.ok);
  assert.deepEqual(result.snapshot, { blocks: [], variables: [] });
});

test("still rejects a variables value that is present but not a list", () => {
  const result = parseTemplateSnapshot({ blocks: [], variables: "projectName" });

  assert.equal(result.ok, false);
});
