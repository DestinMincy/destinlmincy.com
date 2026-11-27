import type { ContractTemplateStatus } from "@/lib/generated/prisma/enums";
import { ContractTemplateStatus as TemplateStatus } from "@/lib/generated/prisma/enums";

export type { ContractTemplateStatus };

export const CONTRACT_TEMPLATE_STATUS_VALUES: ContractTemplateStatus[] =
  Object.values(TemplateStatus);

export const CONTRACT_TEMPLATE_STATUS_LABELS: Record<
  ContractTemplateStatus,
  string
> = {
  DRAFT: "Draft",
  PUBLISHED: "Published",
  ARCHIVED: "Archived",
};

export const CONTRACT_TEMPLATE_STATUS_TONE: Record<
  ContractTemplateStatus,
  "signal" | "success" | "muted" | "accent" | "neutral"
> = {
  DRAFT: "signal",
  PUBLISHED: "success",
  ARCHIVED: "muted",
};

/**
 * Block types available in the v1 contract template editor.
 *
 * The full v1 set is fixed by `context/specs/06-contract-template-editor.md`
 * and `context/project-overview.md`. Five are plain text blocks that carry
 * their body in `TemplateBlock.content`; `table`, `feeSchedule`, and
 * `milestoneList` are structured and carry their payload in
 * `TemplateBlock.data`.
 */
export type BlockType =
  | "heading"
  | "paragraph"
  | "clause"
  | "variable"
  | "table"
  | "feeSchedule"
  | "milestoneList"
  | "signature";

export const BLOCK_TYPE_LABELS: Record<BlockType, string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  clause: "Clause",
  variable: "Variable",
  table: "Table",
  feeSchedule: "Fee/payment schedule",
  milestoneList: "Milestone list",
  signature: "Signature placeholder",
};

/** Declaration order is the order offered in the editor's add-block control. */
export const BLOCK_TYPE_VALUES: BlockType[] = [
  "heading",
  "paragraph",
  "clause",
  "variable",
  "table",
  "feeSchedule",
  "milestoneList",
  "signature",
];

/** Block types whose payload lives in `TemplateBlock.data`. */
export const STRUCTURED_BLOCK_TYPES = [
  "table",
  "feeSchedule",
  "milestoneList",
] as const;

export type StructuredBlockType = (typeof STRUCTURED_BLOCK_TYPES)[number];

export function isStructuredBlockType(
  type: BlockType,
): type is StructuredBlockType {
  return (STRUCTURED_BLOCK_TYPES as readonly BlockType[]).includes(type);
}

/**
 * One row of a fee/payment schedule block: real money.
 *
 * `amountCents` is a whole number of minor units (cents) in the schedule's
 * `currency`, so a schedule can be totalled exactly. `dueOn` stays text
 * ("On signing", "On approval of milestone 2"). An amount is a number, so a
 * template can no longer put a `{{variable}}` in it (owner decision, Unit
 * 17). This block is document content; it does not create or reconcile
 * payment gates, which `PaymentGate` models separately.
 */
export interface FeeScheduleItem {
  label: string;
  amountCents: number;
  dueOn: string;
}

/**
 * One row of a fee schedule saved before amounts were typed: `amount` is
 * free text and may hold a `{{variable}}`. Published template versions and
 * generated contracts are immutable, so this shape is read forever; it is
 * never written for a new block.
 */
export interface LegacyFeeScheduleItem {
  label: string;
  amount: string;
  dueOn: string;
}

/** A fee schedule with typed amounts. The `currency` field marks the shape. */
export interface TypedFeeSchedule {
  kind: "feeSchedule";
  /** ISO 4217 code of a two-decimal currency, e.g. "USD". */
  currency: string;
  items: FeeScheduleItem[];
}

/** A fee schedule in the old text shape. It has no `currency`. */
export interface LegacyFeeSchedule {
  kind: "feeSchedule";
  currency?: undefined;
  items: LegacyFeeScheduleItem[];
}

export type FeeScheduleData = TypedFeeSchedule | LegacyFeeSchedule;

export function isTypedFeeSchedule(
  data: FeeScheduleData,
): data is TypedFeeSchedule {
  return typeof data.currency === "string";
}

/** The currency a new fee schedule starts in (the payment gate default). */
export const DEFAULT_FEE_CURRENCY = "USD";

/**
 * One entry of a milestone list block. Also document content: it does not
 * create `Milestone` rows, which are operational records owned by Unit 11.
 */
export interface MilestoneListItem {
  title: string;
  detail: string;
  targetDate: string;
}

/**
 * Structured block payload. The `kind` tag must match the owning block's
 * `type`, which validation enforces, so a stored table payload can never be
 * read as a fee schedule.
 */
export type TemplateBlockData =
  | { kind: "table"; columns: string[]; rows: string[][] }
  | FeeScheduleData
  | { kind: "milestoneList"; items: MilestoneListItem[] };

export interface TemplateBlock {
  id: string;
  type: BlockType;
  /**
   * Body text for the five text blocks. For structured blocks this is the
   * optional caption rendered above the table or list.
   */
  content: string;
  order: number;
  /** Present only for structured block types. */
  data?: TemplateBlockData;
}

/** Size ceilings applied when parsing an untrusted snapshot. */
export const BLOCK_LIMITS = {
  tableColumns: 8,
  tableRows: 50,
  feeScheduleItems: 50,
  milestoneListItems: 50,
  cellLength: 500,
  blocks: 200,
  blockContentLength: 20_000,
  blockIdLength: 64,
  variables: 100,
  variableLabelLength: 200,
} as const;

/**
 * A variable key: what `{{key}}` in block text can name, so every defined
 * variable can be used and none is longer than a form field name should be.
 */
export const VARIABLE_KEY_PATTERN = /^\w{1,64}$/;

/** Longest value the generate form accepts for one contract variable. */
export const FIELD_VALUE_MAX_LENGTH = 2000;

/** A new, empty payload for a structured block the editor just added. */
export function emptyBlockData(type: StructuredBlockType): TemplateBlockData {
  switch (type) {
    case "table":
      return { kind: "table", columns: ["Item", "Detail"], rows: [["", ""]] };
    case "feeSchedule":
      return {
        kind: "feeSchedule",
        currency: DEFAULT_FEE_CURRENCY,
        items: [{ label: "", amountCents: 0, dueOn: "" }],
      };
    case "milestoneList":
      return {
        kind: "milestoneList",
        items: [{ title: "", detail: "", targetDate: "" }],
      };
  }
}

export interface TemplateVariable {
  key: string;
  label: string;
  required: boolean;
}

export interface TemplateSnapshot {
  blocks: TemplateBlock[];
  variables: TemplateVariable[];
}

export interface TemplateEditorFormValues {
  name: string;
  blocks: TemplateBlock[];
  variables: TemplateVariable[];
}

export interface TemplateEditorState {
  status: "idle" | "saving" | "error";
  error?: string;
}

export interface CreateTemplateFormValues {
  name: string;
  /**
   * A16 "Start from": the id of the template version to copy, or "" for
   * Blank.
   */
  startFrom: string;
}

export interface CreateTemplateFormState {
  status: "idle" | "error";
  values: CreateTemplateFormValues;
  errors: { name?: string };
  formError?: string;
}

export const EMPTY_CREATE_TEMPLATE_VALUES: CreateTemplateFormValues = {
  name: "",
  startFrom: "",
};

/** State type for the save-draft server action (also used by the editor component). */
export interface SaveDraftState {
  status: "idle" | "error";
  error?: string;
  /**
   * Set when a Publish was refused: the reasons for A18 "Can’t publish
   * yet". The draft itself was saved.
   */
  publishBlockers?: string[];
  /**
   * The template's `updatedAt` after a successful save. The editor submits it
   * with the next save so its own saves are never treated as stale.
   */
  concurrencyToken?: string;
}

/** Longest contract title the generate form accepts. */
export const CONTRACT_TITLE_MAX_LENGTH = 200;

export interface GenerateContractFormValues {
  versionId: string;
  signerEmail: string;
  /** The contract's own title; blank means the template's name. */
  title: string;
  /** Contract variable values keyed by variable key. */
  fields: Record<string, string>;
}

/** The contract a successful generation created (A19 "Generated" panel). */
export interface GeneratedContractSummary {
  id: string;
  title: string;
  /** The template version it was generated from. */
  versionNumber: number;
}

/** State type for the generate-contract server action and its form. */
export interface GenerateContractState {
  status: "idle" | "error" | "generated";
  error?: string;
  values?: GenerateContractFormValues;
  /** Set when `status` is "generated": the page keeps the result inline. */
  generated?: GeneratedContractSummary;
}
