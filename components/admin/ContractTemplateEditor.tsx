"use client";

import { useActionState, useState, useCallback, type KeyboardEvent } from "react";

import { PageHead, type Crumb } from "@/components/admin/contracts/PageHead";
import { TemplatePreview } from "@/components/admin/contracts/TemplatePreview";
import {
  templatePublishBlockers,
  variableUsage,
} from "@/lib/contracts/publish-checks";
import type {
  BlockType,
  SaveDraftState,
  TemplateBlock,
  TemplateBlockData,
  TemplateSnapshot,
  TemplateVariable,
} from "@/lib/contracts/types";
import {
  BLOCK_TYPE_VALUES,
  emptyBlockData,
  isStructuredBlockType,
  VARIABLE_KEY_PATTERN,
} from "@/lib/contracts/types";

import { StructuredBlockFields } from "./StructuredBlockFields";

type SaveDraftAction = (
  prevState: SaveDraftState,
  formData: FormData,
) => Promise<SaveDraftState>;

interface ContractTemplateEditorProps {
  initialSnapshot: TemplateSnapshot;
  /** The template's `updatedAt` when the page loaded (ISO string). */
  concurrencyToken: string;
  action: SaveDraftAction;
  /**
   * Page head (A18): breadcrumb, title and sub-line. Save draft, Preview and
   * Publish sit on its right.
   */
  head: { crumbs: Crumb[]; title: string; sub?: string };
  /** The draft's version number, for the "Publish vN" button. */
  versionNumber?: number;
}

/** Block names as the A18 board writes them. Type values are unchanged. */
const BLOCK_LABELS: Record<BlockType, string> = {
  heading: "Heading",
  paragraph: "Paragraph",
  clause: "Clause",
  variable: "Variable",
  table: "Table",
  feeSchedule: "Fee schedule",
  milestoneList: "Milestone list",
  signature: "Signature",
};

function generateId(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Block-based contract template editor. The snapshot (blocks + variables) is
 * serialized to JSON and submitted in a hidden field; the server action
 * persists it to the current draft version. Publish saves the draft the same
 * way and then publishes it; "Can’t publish yet" lists what stops that
 * (`templatePublishBlockers`, the same check the server runs).
 */
export function ContractTemplateEditor({
  initialSnapshot,
  concurrencyToken,
  action,
  head,
  versionNumber,
}: ContractTemplateEditorProps) {
  const [blocks, setBlocks] = useState<TemplateBlock[]>(
    initialSnapshot.blocks,
  );
  const [variables, setVariables] = useState<TemplateVariable[]>(
    initialSnapshot.variables,
  );
  const [addBlockType, setAddBlockType] = useState<BlockType>("paragraph");
  const [newKey, setNewKey] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [variableError, setVariableError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const [saveState, formAction, isPending] = useActionState(action, {
    status: "idle",
  });

  // --- Block mutations ---

  const addBlock = useCallback(() => {
    setBlocks((prev) => [
      ...prev,
      {
        id: generateId(),
        type: addBlockType,
        content: "",
        order: prev.length,
        // Structured blocks need a starting payload: validation rejects a
        // table with no columns, so an empty one could never be saved.
        ...(isStructuredBlockType(addBlockType)
          ? { data: emptyBlockData(addBlockType) }
          : {}),
      },
    ]);
  }, [addBlockType]);

  const removeBlock = useCallback((blockId: string) => {
    setBlocks((prev) => prev.filter((b) => b.id !== blockId));
  }, []);

  const updateBlockContent = useCallback(
    (blockId: string, content: string) => {
      setBlocks((prev) =>
        prev.map((b) => (b.id === blockId ? { ...b, content } : b)),
      );
    },
    [],
  );

  const updateBlockData = useCallback(
    (blockId: string, data: TemplateBlockData) => {
      setBlocks((prev) =>
        prev.map((b) => (b.id === blockId ? { ...b, data } : b)),
      );
    },
    [],
  );

  const moveBlock = useCallback((index: number, direction: "up" | "down") => {
    setBlocks((prev) => {
      const next = [...prev];
      const swapWith = direction === "up" ? index - 1 : index + 1;
      if (swapWith < 0 || swapWith >= next.length) return prev;
      [next[index], next[swapWith]] = [next[swapWith], next[index]];
      return next.map((b, i) => ({ ...b, order: i }));
    });
  }, []);

  // --- Variable mutations ---

  const addVariable = useCallback(() => {
    const key = newKey.trim();
    if (!key) {
      setVariableError("Enter a variable key.");
      return;
    }
    if (!VARIABLE_KEY_PATTERN.test(key)) {
      setVariableError(
        "A variable key may use only letters, numbers and underscores, 64 characters at most.",
      );
      return;
    }
    if (variables.some((v) => v.key === key)) {
      setVariableError(`The variable key "${key}" is used more than once.`);
      return;
    }
    setVariables((prev) => [
      ...prev,
      { key, label: newLabel.trim(), required: false },
    ]);
    setNewKey("");
    setNewLabel("");
    setVariableError(null);
  }, [newKey, newLabel, variables]);

  // Enter in the add-variable inputs adds the variable instead of saving.
  const onAddKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      addVariable();
    }
  };

  const removeVariable = useCallback((key: string) => {
    setVariables((prev) => prev.filter((v) => v.key !== key));
  }, []);

  const updateVariable = useCallback(
    (key: string, patch: Partial<TemplateVariable>) => {
      setVariables((prev) =>
        prev.map((v) => (v.key === key ? { ...v, ...patch } : v)),
      );
    },
    [],
  );

  const snapshot: TemplateSnapshot = {
    blocks: blocks.map((b, i) => ({ ...b, order: i })),
    variables,
  };

  const saved = !isPending && !saveState.error && saveState.concurrencyToken;

  const usage = variableUsage(snapshot.blocks);
  // Live reasons from what is on screen. The server's own reasons are shown
  // when it refused a publish for something this view did not predict.
  const liveBlockers = templatePublishBlockers(snapshot);
  const blockers =
    liveBlockers.length > 0 ? liveBlockers : (saveState.publishBlockers ?? []);

  return (
    <form className="ac-editor" action={formAction} noValidate>
      <input
        type="hidden"
        name="snapshot"
        value={JSON.stringify(snapshot)}
      />
      <input
        type="hidden"
        name="concurrencyToken"
        value={saveState.concurrencyToken ?? concurrencyToken}
      />

      <PageHead
        crumbs={head.crumbs}
        title={head.title}
        sub={head.sub}
        actions={
          <div className="ac-save">
            <p className="lbl" role="status">
              {isPending ? "Saving" : saved ? "Draft saved." : ""}
            </p>
            <button
              className="btn btn--sm btn--secondary"
              type="submit"
              disabled={isPending}
            >
              {isPending ? "Saving" : "Save draft"}
            </button>
            <button
              className="btn btn--sm btn--secondary"
              type="button"
              aria-pressed={previewing}
              onClick={() => setPreviewing((on) => !on)}
            >
              Preview
            </button>
            <button
              className="btn btn--sm btn--primary"
              type="submit"
              name="intent"
              value="publish"
              disabled={isPending || liveBlockers.length > 0}
            >
              {versionNumber ? `Publish v${versionNumber}` : "Publish"}
            </button>
          </div>
        }
      />

      {saveState.error ? (
        <p className="notice notice--bad" role="alert">
          {saveState.error}
        </p>
      ) : null}

      <div className="ac-editor-grid">
        {previewing ? (
          <section className="panel panel--clip" aria-labelledby="draft-preview-heading">
            <div className="panel__head">
              <h2 className="panel__title" id="draft-preview-heading">
                {versionNumber ? `Preview, v${versionNumber}` : "Preview"}
              </h2>
            </div>
            <div className="panel__body">
              <TemplatePreview blocks={snapshot.blocks} />
            </div>
          </section>
        ) : null}

        <div className="ac-col" hidden={previewing}>
          <h2 className="sr-only">Content blocks</h2>
          {blocks.length === 0 ? (
            <div className="panel ac-empty-blocks">
              No blocks yet. Choose a block type below and add it.
            </div>
          ) : (
            <ol className="ac-blocks">
              {blocks.map((block, index) => {
                const label = BLOCK_LABELS[block.type];
                return (
                  <li key={block.id} className="panel panel--clip">
                    <div className="ac-block__head">
                      <p className="ac-block__type">{label}</p>
                      <button
                        type="button"
                        className="btn btn--sm btn--quiet"
                        onClick={() => moveBlock(index, "up")}
                        disabled={index === 0}
                        aria-label="Move block up"
                      >
                        Up
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--quiet"
                        onClick={() => moveBlock(index, "down")}
                        disabled={index === blocks.length - 1}
                        aria-label="Move block down"
                      >
                        Down
                      </button>
                      <button
                        type="button"
                        className="btn btn--sm btn--quiet ac-remove"
                        onClick={() => removeBlock(block.id)}
                        aria-label={`Remove ${label} block`}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="ac-block__body">
                      {isStructuredBlockType(block.type) && block.data ? (
                        <>
                          <div className="field">
                            <label htmlFor={`block-caption-${block.id}`}>
                              Caption
                            </label>
                            <input
                              id={`block-caption-${block.id}`}
                              className="input"
                              type="text"
                              value={block.content}
                              onChange={(e) =>
                                updateBlockContent(block.id, e.target.value)
                              }
                              placeholder={`${label} heading shown above the rows`}
                            />
                          </div>
                          <StructuredBlockFields
                            blockId={block.id}
                            data={block.data}
                            onChange={(data) => updateBlockData(block.id, data)}
                          />
                        </>
                      ) : block.type === "heading" || block.type === "variable" ? (
                        <input
                          className={
                            block.type === "heading"
                              ? "input ac-input--heading"
                              : "input"
                          }
                          type="text"
                          aria-label={`${label} content`}
                          value={block.content}
                          onChange={(e) =>
                            updateBlockContent(block.id, e.target.value)
                          }
                          placeholder={
                            block.type === "variable"
                              ? "Variable key (e.g. clientName)"
                              : `${label} content`
                          }
                        />
                      ) : (
                        <>
                          <textarea
                            className="textarea"
                            aria-label={`${label} content`}
                            rows={block.type === "signature" ? 2 : 3}
                            value={block.content}
                            onChange={(e) =>
                              updateBlockContent(block.id, e.target.value)
                            }
                            placeholder={`${label} content`}
                          />
                          {block.type === "signature" ? (
                            <p className="help">
                              Client and Destin L Mincy sign lines. DocuSign
                              anchors are placed here automatically.
                            </p>
                          ) : null}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <div className="panel ac-addblock">
            <div className="field">
              <label htmlFor="add-block-type">Block type to add</label>
              <select
                id="add-block-type"
                className="select"
                value={addBlockType}
                onChange={(e) => setAddBlockType(e.target.value as BlockType)}
              >
                {BLOCK_TYPE_VALUES.map((type) => (
                  <option key={type} value={type}>
                    {BLOCK_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={addBlock}
            >
              Add block
            </button>
          </div>
        </div>

        <div className="ac-col ac-col--side">
          <section
            className="panel panel--clip ac-vars"
            aria-labelledby="variables-heading"
          >
            <div className="panel__head">
              <h2 className="panel__title" id="variables-heading">
                Template variables
              </h2>
            </div>

            {variables.length === 0 ? (
              <p className="ad-empty">
                No custom variables. Add variables that contract generators
                will fill in per contract.
              </p>
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th scope="col">Variable</th>
                    <th scope="col">Label</th>
                    <th scope="col">Used</th>
                  </tr>
                </thead>
                <tbody>
                  {variables.map((variable) => {
                    const used = usage.get(variable.key) ?? 0;
                    return (
                      <tr key={variable.key}>
                        <td data-label="Variable">
                          <div className="ac-var-key">
                            <code className="ac-code">{variable.key}</code>
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={variable.required}
                                onChange={(e) =>
                                  updateVariable(variable.key, {
                                    required: e.target.checked,
                                  })
                                }
                              />
                              Required
                            </label>
                          </div>
                        </td>
                        <td data-label="Label" className="ac-var-label">
                          <input
                            className="input"
                            type="text"
                            aria-label={`Label for ${variable.key}`}
                            value={variable.label}
                            onChange={(e) =>
                              updateVariable(variable.key, {
                                label: e.target.value,
                              })
                            }
                            placeholder="Human-readable label"
                          />
                        </td>
                        <td data-label="Used">
                          <div className="ac-var-used">
                            {used > 0 ? (
                              <span className="tab">{used}</span>
                            ) : (
                              <span className="pill pill--bad">Unused</span>
                            )}
                            <button
                              type="button"
                              className="btn btn--quiet ac-remove"
                              onClick={() => removeVariable(variable.key)}
                              aria-label={`Remove variable ${variable.label || variable.key}`}
                            >
                              Remove
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            <div className="ac-varadd">
              <input
                className="input"
                type="text"
                aria-label="Variable key"
                placeholder="variableKey"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                onKeyDown={onAddKeyDown}
              />
              <input
                className="input"
                type="text"
                aria-label="Label"
                placeholder="Human-readable label"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={onAddKeyDown}
              />
              <button
                type="button"
                className="btn btn--sm btn--secondary"
                onClick={addVariable}
              >
                Add
              </button>
            </div>
            {variableError ? (
              <p className="field-error ac-varadd-error" role="alert">
                {variableError}
              </p>
            ) : null}
          </section>

          {blockers.length > 0 ? (
            <section className="ac-alert" aria-labelledby="cant-publish-heading">
              <p className="ac-alert__title" id="cant-publish-heading">
                Can’t publish yet
              </p>
              <ul>
                {blockers.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
    </form>
  );
}
