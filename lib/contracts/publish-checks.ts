import { legacyFeeScheduleBlocks } from "@/lib/contracts/fees";
import {
  isTypedFeeSchedule,
  type TemplateBlock,
  type TemplateSnapshot,
} from "@/lib/contracts/types";

/**
 * What stops a draft template version from being published (A18 "Can’t
 * publish yet"). Pure, so the editor shows the reasons as you type and the
 * server refuses the publish for exactly the same ones.
 */

/** Every piece of text in a block that can hold a `{{key}}`. */
function blockText(block: TemplateBlock): string {
  const parts = [block.content];
  if (block.data?.kind === "table") {
    parts.push(...block.data.columns, ...block.data.rows.flat());
  } else if (block.data?.kind === "feeSchedule") {
    if (isTypedFeeSchedule(block.data)) {
      // Typed amounts are numbers: only the label and "when" are text.
      for (const item of block.data.items) parts.push(item.label, item.dueOn);
    } else {
      for (const item of block.data.items) {
        parts.push(item.label, item.amount, item.dueOn);
      }
    }
  } else if (block.data?.kind === "milestoneList") {
    for (const item of block.data.items) {
      parts.push(item.title, item.detail, item.targetDate);
    }
  }
  return parts.join("\n");
}

/**
 * How many times each variable key is used: once per `{{key}}` anywhere in a
 * block's text and once per Variable block naming it. Keys that are used but
 * not defined are counted too.
 */
export function variableUsage(blocks: TemplateBlock[]): Map<string, number> {
  const usage = new Map<string, number>();
  const count = (key: string) => usage.set(key, (usage.get(key) ?? 0) + 1);
  for (const block of blocks) {
    if (block.type === "variable" && block.content.trim()) {
      count(block.content.trim());
    }
    for (const match of blockText(block).matchAll(/\{\{(\w+)\}\}/g)) {
      count(match[1]);
    }
  }
  return usage;
}

/**
 * The reasons a draft cannot be published yet, in the order they are shown.
 * Empty means it can. A caller that already holds `variableUsage` for the
 * snapshot's blocks passes it, so the blocks are scanned once.
 */
export function templatePublishBlockers(
  snapshot: TemplateSnapshot,
  usage: Map<string, number> = variableUsage(snapshot.blocks),
): string[] {
  const reasons: string[] = [];

  if (snapshot.blocks.length === 0) {
    reasons.push("Add at least one block.");
  }

  const defined = new Set(snapshot.variables.map((variable) => variable.key));

  for (const variable of snapshot.variables) {
    if (!usage.has(variable.key)) {
      reasons.push(
        `“${variable.key}” is defined but never used. Use it or remove it.`,
      );
    }
  }
  for (const key of usage.keys()) {
    // An undefined key has no field on the generate form, so the PDF would
    // print it as a placeholder.
    if (!defined.has(key)) {
      reasons.push(`“${key}” is used but not defined. Add it or remove it.`);
    }
  }

  for (const position of legacyFeeScheduleBlocks(snapshot)) {
    reasons.push(
      `The fee schedule in block ${position} has text amounts. Enter each amount as a number.`,
    );
  }

  return reasons;
}
