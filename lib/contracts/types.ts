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
 * One row of a fee/payment schedule block.
 *
 * `amount` and `dueOn` are text, not numbers or dates, for two reasons:
 * templates are reused across contracts and usually interpolate a variable
 * (`{{depositAmount}}`) rather than a literal, and payment obligations are
 * modeled separately by `PaymentGate`. This block is document content; it
 * does not create or reconcile payment gates. See the open decision recorded
 * in `context/progress-tracker.md`.
 */
export interface FeeScheduleItem {
  label: string;
  amount: string;
  dueOn: string;
}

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
  | { kind: "feeSchedule"; items: FeeScheduleItem[] }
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
} as const;

/** A new, empty payload for a structured block the editor just added. */
export function emptyBlockData(type: StructuredBlockType): TemplateBlockData {
  switch (type) {
    case "table":
      return { kind: "table", columns: ["Item", "Detail"], rows: [["", ""]] };
    case "feeSchedule":
      return {
        kind: "feeSchedule",
        items: [{ label: "", amount: "", dueOn: "" }],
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

export interface CreateTemplateFormState {
  status: "idle" | "error";
  values: { name: string };
  errors: { name?: string };
  formError?: string;
}

export const EMPTY_CREATE_TEMPLATE_VALUES = { name: "" } as const;

/** State type for the save-draft server action (also used by the editor component). */
export interface SaveDraftState {
  status: "idle" | "error";
  error?: string;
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
