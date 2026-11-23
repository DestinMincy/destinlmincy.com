import {
  DEFAULT_FEE_CURRENCY,
  type FeeScheduleItem,
  isTypedFeeSchedule,
  type LegacyFeeSchedule,
  type TemplateSnapshot,
  type TypedFeeSchedule,
} from "@/lib/contracts/types";

/**
 * Money for the fee schedule block (Unit 17): integer cents plus a currency,
 * so a schedule totals exactly. Pure, and shared by the validator, the
 * editor, the template preview and the PDF so they always agree on a figure.
 *
 * Schedules saved before this (text amounts, no currency) are still read
 * everywhere. They are converted only when that loses nothing: see
 * `convertLegacyFeeSchedule`.
 */

/** The largest amount one row may hold: 999,999,999.99. */
export const MAX_FEE_AMOUNT_CENTS = 99_999_999_999;

/**
 * Whether `code` is an ISO 4217 currency the runtime knows whose minor unit
 * is a hundredth. Amounts are stored in cents, so a currency with no minor
 * unit (JPY) or three decimals (KWD) is refused rather than mis-scaled.
 */
export function isSupportedFeeCurrency(code: unknown): code is string {
  if (typeof code !== "string" || !/^[A-Z]{3}$/.test(code)) return false;
  try {
    const format = new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    });
    return format.resolvedOptions().maximumFractionDigits === 2;
  } catch {
    return false;
  }
}

export function isValidFeeAmountCents(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_FEE_AMOUNT_CENTS
  );
}

/** A plain number with at most two decimals: "3600", "3600.5", "3600.50". */
const PLAIN_AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;

/** Cents from a plain decimal string, by digits so no float rounding occurs. */
function plainAmountToCents(text: string): number | null {
  if (!PLAIN_AMOUNT.test(text)) return null;
  const [whole, fraction = ""] = text.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/**
 * Reads an amount typed into the editor. Forgiving about presentation
 * ("$3,600.00", " 3600 "), strict about value: anything that is not a
 * non-negative number with at most two decimals is null.
 */
export function parseFeeAmountInput(input: string): number | null {
  const text = input.trim().replace(/^\$/, "").replace(/,/g, "").trim();
  return plainAmountToCents(text);
}

/** The value an amount input shows for stored cents: "3600.00". */
export function feeAmountInputValue(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** "$3,600.00". Falls back to "3600.00 XYZ" for a currency Intl rejects. */
export function formatFeeAmount(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
      cents / 100,
    );
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

export function feeScheduleTotalCents(
  items: readonly Pick<FeeScheduleItem, "amountCents">[],
): number {
  return items.reduce((sum, item) => sum + item.amountCents, 0);
}

/**
 * Converts an old text-amount schedule to typed amounts, or returns null
 * when that would lose or invent anything. It converts only when every
 * amount is a plain number ("3600", "3600.50"): a `{{variable}}`, a currency
 * symbol, a thousands separator, words or a blank amount all leave the
 * schedule as it is. The same rule is applied in SQL by the migration
 * `20261124120300_type_draft_fee_schedule_amounts`.
 *
 * A plain number names no currency, so the converted schedule takes the
 * default (USD), which the editor shows and lets the admin change.
 */
export function convertLegacyFeeSchedule(
  legacy: LegacyFeeSchedule,
): TypedFeeSchedule | null {
  const items: FeeScheduleItem[] = [];
  for (const item of legacy.items) {
    const amountCents = plainAmountToCents(item.amount);
    if (amountCents === null) return null;
    items.push({ label: item.label, dueOn: item.dueOn, amountCents });
  }
  return { kind: "feeSchedule", currency: DEFAULT_FEE_CURRENCY, items };
}

/**
 * A copy of `snapshot` for a new draft: every old fee schedule that converts
 * losslessly is typed, the rest are carried over unchanged. Used when a draft
 * is started from a published version, which may predate typed amounts.
 */
export function upgradeSnapshotFeeSchedules(
  snapshot: TemplateSnapshot,
): TemplateSnapshot {
  return {
    ...snapshot,
    blocks: snapshot.blocks.map((block) => {
      if (block.data?.kind !== "feeSchedule" || isTypedFeeSchedule(block.data)) {
        return block;
      }
      const converted = convertLegacyFeeSchedule(block.data);
      return converted ? { ...block, data: converted } : block;
    }),
  };
}

/** 1-based positions of the blocks that still hold an old text-amount schedule. */
export function legacyFeeScheduleBlocks(snapshot: TemplateSnapshot): number[] {
  return snapshot.blocks.flatMap((block, index) =>
    block.data?.kind === "feeSchedule" && !isTypedFeeSchedule(block.data)
      ? [index + 1]
      : [],
  );
}
