import { isSupportedFeeCurrency, isValidFeeAmountCents } from "@/lib/contracts/fees";
import {
  BLOCK_LIMITS,
  BLOCK_TYPE_VALUES,
  type BlockType,
  type FeeScheduleItem,
  type LegacyFeeScheduleItem,
  isStructuredBlockType,
  type StructuredBlockType,
  type TemplateBlock,
  type TemplateBlockData,
  type TemplateSnapshot,
  type TemplateVariable,
  VARIABLE_KEY_PATTERN,
} from "@/lib/contracts/types";

export type SnapshotParseResult =
  | { ok: true; snapshot: TemplateSnapshot }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBlockType(value: unknown): value is BlockType {
  return BLOCK_TYPE_VALUES.includes(value as BlockType);
}

type DataParseResult =
  | { ok: true; data: TemplateBlockData }
  | { ok: false; error: string };

/** Rejects non-strings and over-long cells so one block cannot bloat the row. */
function parseCell(
  value: unknown,
  describe: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: `${describe} must be text.` };
  }
  if (value.length > BLOCK_LIMITS.cellLength) {
    return {
      ok: false,
      error: `${describe} must be ${BLOCK_LIMITS.cellLength} characters or fewer.`,
    };
  }
  return { ok: true, value };
}

function parseTableData(raw: unknown, position: number): DataParseResult {
  if (!isRecord(raw)) {
    return {
      ok: false,
      error: `Block ${position} is missing its table content.`,
    };
  }
  if (!Array.isArray(raw.columns) || raw.columns.length === 0) {
    return {
      ok: false,
      error: `Block ${position} needs at least one table column.`,
    };
  }
  if (raw.columns.length > BLOCK_LIMITS.tableColumns) {
    return {
      ok: false,
      error: `Block ${position} may have at most ${BLOCK_LIMITS.tableColumns} table columns.`,
    };
  }
  if (!Array.isArray(raw.rows)) {
    return {
      ok: false,
      error: `Block ${position} table rows could not be read.`,
    };
  }
  if (raw.rows.length > BLOCK_LIMITS.tableRows) {
    return {
      ok: false,
      error: `Block ${position} may have at most ${BLOCK_LIMITS.tableRows} table rows.`,
    };
  }

  const columns: string[] = [];
  for (const [i, column] of raw.columns.entries()) {
    const parsed = parseCell(column, `Block ${position} column ${i + 1}`);
    if (!parsed.ok) return parsed;
    columns.push(parsed.value);
  }

  const rows: string[][] = [];
  for (const [rowIndex, rawRow] of raw.rows.entries()) {
    if (!Array.isArray(rawRow)) {
      return {
        ok: false,
        error: `Block ${position} row ${rowIndex + 1} could not be read.`,
      };
    }
    // A ragged row would silently drop or shift cells when rendered, so the
    // row shape must match the header exactly.
    if (rawRow.length !== columns.length) {
      return {
        ok: false,
        error: `Block ${position} row ${rowIndex + 1} must have ${columns.length} cells.`,
      };
    }
    const row: string[] = [];
    for (const [cellIndex, cell] of rawRow.entries()) {
      const parsed = parseCell(
        cell,
        `Block ${position} row ${rowIndex + 1} cell ${cellIndex + 1}`,
      );
      if (!parsed.ok) return parsed;
      row.push(parsed.value);
    }
    rows.push(row);
  }

  return { ok: true, data: { kind: "table", columns, rows } };
}

function parseFeeScheduleData(raw: unknown, position: number): DataParseResult {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    return {
      ok: false,
      error: `Block ${position} is missing its fee schedule rows.`,
    };
  }
  if (raw.items.length > BLOCK_LIMITS.feeScheduleItems) {
    return {
      ok: false,
      error: `Block ${position} may have at most ${BLOCK_LIMITS.feeScheduleItems} fee schedule rows.`,
    };
  }

  // The typed shape (Unit 17) carries a currency; a schedule without one is
  // the old text shape, which published versions and generated contracts
  // still hold and which must keep parsing exactly as before.
  if (raw.currency !== undefined) {
    return parseTypedFeeScheduleData(raw.currency, raw.items, position);
  }

  const items: LegacyFeeScheduleItem[] = [];
  for (const [i, rawItem] of raw.items.entries()) {
    if (!isRecord(rawItem)) {
      return {
        ok: false,
        error: `Block ${position} fee schedule row ${i + 1} could not be read.`,
      };
    }
    const label = parseCell(
      rawItem.label,
      `Block ${position} fee row ${i + 1} label`,
    );
    if (!label.ok) return label;
    const amount = parseCell(
      rawItem.amount,
      `Block ${position} fee row ${i + 1} amount`,
    );
    if (!amount.ok) return amount;
    const dueOn = parseCell(
      rawItem.dueOn,
      `Block ${position} fee row ${i + 1} due date`,
    );
    if (!dueOn.ok) return dueOn;
    items.push({
      label: label.value,
      amount: amount.value,
      dueOn: dueOn.value,
    });
  }

  return { ok: true, data: { kind: "feeSchedule", items } };
}

/** A fee schedule with real money: integer cents in one supported currency. */
function parseTypedFeeScheduleData(
  rawCurrency: unknown,
  rawItems: unknown[],
  position: number,
): DataParseResult {
  if (!isSupportedFeeCurrency(rawCurrency)) {
    return {
      ok: false,
      error: `Block ${position} fee schedule currency must be a three-letter code such as USD.`,
    };
  }

  const items: FeeScheduleItem[] = [];
  for (const [i, rawItem] of rawItems.entries()) {
    if (!isRecord(rawItem)) {
      return {
        ok: false,
        error: `Block ${position} fee schedule row ${i + 1} could not be read.`,
      };
    }
    const label = parseCell(
      rawItem.label,
      `Block ${position} fee row ${i + 1} label`,
    );
    if (!label.ok) return label;
    const dueOn = parseCell(
      rawItem.dueOn,
      `Block ${position} fee row ${i + 1} due date`,
    );
    if (!dueOn.ok) return dueOn;
    if (!isValidFeeAmountCents(rawItem.amountCents)) {
      return {
        ok: false,
        error: `Block ${position} fee row ${i + 1} amount must be a number, such as 3600.00.`,
      };
    }
    items.push({
      label: label.value,
      dueOn: dueOn.value,
      amountCents: rawItem.amountCents,
    });
  }

  return {
    ok: true,
    data: { kind: "feeSchedule", currency: rawCurrency, items },
  };
}

function parseMilestoneListData(
  raw: unknown,
  position: number,
): DataParseResult {
  if (!isRecord(raw) || !Array.isArray(raw.items)) {
    return {
      ok: false,
      error: `Block ${position} is missing its milestone entries.`,
    };
  }
  if (raw.items.length > BLOCK_LIMITS.milestoneListItems) {
    return {
      ok: false,
      error: `Block ${position} may have at most ${BLOCK_LIMITS.milestoneListItems} milestone entries.`,
    };
  }

  const items: { title: string; detail: string; targetDate: string }[] = [];
  for (const [i, rawItem] of raw.items.entries()) {
    if (!isRecord(rawItem)) {
      return {
        ok: false,
        error: `Block ${position} milestone ${i + 1} could not be read.`,
      };
    }
    const title = parseCell(
      rawItem.title,
      `Block ${position} milestone ${i + 1} title`,
    );
    if (!title.ok) return title;
    const detail = parseCell(
      rawItem.detail,
      `Block ${position} milestone ${i + 1} detail`,
    );
    if (!detail.ok) return detail;
    const targetDate = parseCell(
      rawItem.targetDate,
      `Block ${position} milestone ${i + 1} target date`,
    );
    if (!targetDate.ok) return targetDate;
    items.push({
      title: title.value,
      detail: detail.value,
      targetDate: targetDate.value,
    });
  }

  return { ok: true, data: { kind: "milestoneList", items } };
}

/**
 * Parses the payload of a structured block. The payload's `kind` must match
 * the block's own type so a stored table can never be reinterpreted as a fee
 * schedule after an editor change.
 */
function parseBlockData(
  type: StructuredBlockType,
  raw: unknown,
  position: number,
): DataParseResult {
  if (isRecord(raw) && raw.kind !== undefined && raw.kind !== type) {
    return {
      ok: false,
      error: `Block ${position} content does not match its ${type} type.`,
    };
  }
  switch (type) {
    case "table":
      return parseTableData(raw, position);
    case "feeSchedule":
      return parseFeeScheduleData(raw, position);
    case "milestoneList":
      return parseMilestoneListData(raw, position);
  }
}

/**
 * Validates an untrusted template snapshot (editor form submission or stored
 * JSON) against `TemplateSnapshot`. Returns a rebuilt snapshot holding only
 * the known fields, or the first problem found.
 */
export function parseTemplateSnapshot(value: unknown): SnapshotParseResult {
  if (!isRecord(value)) {
    return { ok: false, error: "The template content could not be read." };
  }
  if (!Array.isArray(value.blocks)) {
    return { ok: false, error: "The template content blocks are missing." };
  }
  // Drafts created before the template editor existed were stored as
  // `{ note, blocks: [] }` with no variables list: that reads as none.
  const rawVariables = value.variables === undefined ? [] : value.variables;
  if (!Array.isArray(rawVariables)) {
    return { ok: false, error: "The template variables could not be read." };
  }

  if (value.blocks.length > BLOCK_LIMITS.blocks) {
    return {
      ok: false,
      error: `A template may have at most ${BLOCK_LIMITS.blocks} blocks.`,
    };
  }
  if (rawVariables.length > BLOCK_LIMITS.variables) {
    return {
      ok: false,
      error: `A template may have at most ${BLOCK_LIMITS.variables} variables.`,
    };
  }

  const blocks: TemplateBlock[] = [];
  const seenIds = new Set<string>();
  for (const [index, raw] of value.blocks.entries()) {
    const position = index + 1;
    if (!isRecord(raw)) {
      return { ok: false, error: `Block ${position} could not be read.` };
    }
    if (!isBlockType(raw.type)) {
      return { ok: false, error: `Block ${position} has an unsupported type.` };
    }
    if (typeof raw.id !== "string" || !raw.id.trim()) {
      return { ok: false, error: `Block ${position} is missing its id.` };
    }
    if (raw.id.length > BLOCK_LIMITS.blockIdLength) {
      return {
        ok: false,
        error: `Block ${position} id must be ${BLOCK_LIMITS.blockIdLength} characters or fewer.`,
      };
    }
    if (seenIds.has(raw.id)) {
      return { ok: false, error: `Block ${position} repeats the id of another block.` };
    }
    seenIds.add(raw.id);
    if (typeof raw.content !== "string") {
      return { ok: false, error: `Block ${position} content must be text.` };
    }
    if (raw.content.length > BLOCK_LIMITS.blockContentLength) {
      return {
        ok: false,
        error: `Block ${position} content must be ${BLOCK_LIMITS.blockContentLength} characters or fewer.`,
      };
    }

    const block: TemplateBlock = {
      id: raw.id,
      type: raw.type,
      // A Variable block's content is a key. It is trimmed here so the
      // publish check, the generate form and the PDF all read the same key.
      content: raw.type === "variable" ? raw.content.trim() : raw.content,
      order: index,
    };

    if (isStructuredBlockType(raw.type)) {
      const parsed = parseBlockData(raw.type, raw.data, position);
      if (!parsed.ok) return parsed;
      block.data = parsed.data;
    }
    // Text blocks keep no payload: `data` is dropped rather than carried
    // through, so changing a block's type cannot leave a stale structured
    // payload behind.

    blocks.push(block);
  }

  const variables: TemplateVariable[] = [];
  const seenKeys = new Set<string>();
  for (const [index, raw] of rawVariables.entries()) {
    const position = index + 1;
    if (!isRecord(raw)) {
      return { ok: false, error: `Variable ${position} could not be read.` };
    }
    const key = typeof raw.key === "string" ? raw.key.trim() : "";
    if (!key) {
      return { ok: false, error: `Variable ${position} needs a key.` };
    }
    if (!VARIABLE_KEY_PATTERN.test(key)) {
      return {
        ok: false,
        error: `Variable ${position} key may use only letters, numbers and underscores, 64 characters at most.`,
      };
    }
    if (seenKeys.has(key)) {
      return { ok: false, error: `The variable key "${key}" is used more than once.` };
    }
    seenKeys.add(key);
    if (raw.label !== undefined && typeof raw.label !== "string") {
      return { ok: false, error: `Variable "${key}" label must be text.` };
    }
    if (
      typeof raw.label === "string" &&
      raw.label.length > BLOCK_LIMITS.variableLabelLength
    ) {
      return {
        ok: false,
        error: `Variable "${key}" label must be ${BLOCK_LIMITS.variableLabelLength} characters or fewer.`,
      };
    }
    if (raw.required !== undefined && typeof raw.required !== "boolean") {
      return { ok: false, error: `Variable "${key}" required flag must be true or false.` };
    }
    variables.push({
      key,
      label: typeof raw.label === "string" ? raw.label : "",
      required: raw.required === true,
    });
  }

  return { ok: true, snapshot: { blocks, variables } };
}
