"use client";

import type {
  FeeScheduleItem,
  MilestoneListItem,
  TemplateBlockData,
} from "@/lib/contracts/types";
import { BLOCK_LIMITS } from "@/lib/contracts/types";

/**
 * Editors for the three structured contract block types (Unit 06): table,
 * fee/payment schedule, and milestone list. Kept out of
 * `ContractTemplateEditor` so that component stays focused on snapshot state
 * and submission.
 *
 * Every field is a controlled input whose change lifts a whole new
 * `TemplateBlockData` to the parent. The parent owns the snapshot, so these
 * components hold no state of their own.
 */

interface StructuredBlockFieldsProps {
  blockId: string;
  data: TemplateBlockData;
  onChange: (data: TemplateBlockData) => void;
}

const rowStyle: React.CSSProperties = {
  display: "grid",
  gap: "8px",
  alignItems: "end",
  border: "1px solid var(--border)",
  padding: "10px 12px",
  background: "var(--surface-panel)",
};

const listStyle: React.CSSProperties = {
  display: "grid",
  gap: "8px",
  margin: 0,
  padding: 0,
  listStyle: "none",
};

const legendStyle: React.CSSProperties = {
  color: "var(--text-muted)",
  display: "block",
  fontSize: "0.78rem",
  fontWeight: 800,
  letterSpacing: "0.12em",
  marginBottom: "6px",
  textTransform: "uppercase",
};

const smallLabelStyle: React.CSSProperties = { fontSize: "0.8rem" };

function AddButton({
  onAdd,
  addLabel,
  disabled,
}: {
  onAdd: () => void;
  addLabel: string;
  disabled: boolean;
}) {
  return (
    <div className="button-row" style={{ marginTop: "4px" }}>
      <button
        type="button"
        className="button button--secondary button--compact"
        onClick={onAdd}
        disabled={disabled}
      >
        {addLabel}
      </button>
    </div>
  );
}

function TableFields({
  blockId,
  data,
  onChange,
}: {
  blockId: string;
  data: Extract<TemplateBlockData, { kind: "table" }>;
  onChange: (data: TemplateBlockData) => void;
}) {
  const { columns, rows } = data;

  const setColumn = (index: number, value: string) => {
    onChange({
      ...data,
      columns: columns.map((c, i) => (i === index ? value : c)),
    });
  };

  const setCell = (rowIndex: number, cellIndex: number, value: string) => {
    onChange({
      ...data,
      rows: rows.map((row, i) =>
        i === rowIndex ? row.map((c, j) => (j === cellIndex ? value : c)) : row,
      ),
    });
  };

  // Column and row widths are kept in lockstep so every row always matches
  // the header width, which is what validation requires.
  const addColumn = () => {
    onChange({
      ...data,
      columns: [...columns, ""],
      rows: rows.map((row) => [...row, ""]),
    });
  };

  const removeLastColumn = () => {
    onChange({
      ...data,
      columns: columns.slice(0, -1),
      rows: rows.map((row) => row.slice(0, -1)),
    });
  };

  const gridTemplate = `repeat(${columns.length}, minmax(0, 1fr)) auto`;

  return (
    <div style={{ display: "grid", gap: "12px" }}>
      <div>
        <span style={legendStyle}>Columns</span>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: gridTemplate,
            gap: "8px",
            alignItems: "end",
          }}
        >
          {columns.map((column, index) => (
            <div className="field" key={`${blockId}-col-${index}`}>
              <label htmlFor={`${blockId}-col-${index}`} style={smallLabelStyle}>
                Column {index + 1}
              </label>
              <input
                id={`${blockId}-col-${index}`}
                type="text"
                value={column}
                onChange={(e) => setColumn(index, e.target.value)}
                placeholder="Header"
              />
            </div>
          ))}
          <button
            type="button"
            className="link-button--danger"
            onClick={removeLastColumn}
            disabled={columns.length <= 1}
            aria-label="Remove the last table column"
          >
            Remove column
          </button>
        </div>
        <AddButton
          onAdd={addColumn}
          addLabel="Add column"
          disabled={columns.length >= BLOCK_LIMITS.tableColumns}
        />
      </div>

      <div>
        <span style={legendStyle}>Rows</span>
        <ul style={listStyle}>
          {rows.map((row, rowIndex) => (
            <li
              key={`${blockId}-row-${rowIndex}`}
              style={{ ...rowStyle, gridTemplateColumns: gridTemplate }}
            >
              {row.map((cell, cellIndex) => (
                <div className="field" key={cellIndex}>
                  <label
                    htmlFor={`${blockId}-cell-${rowIndex}-${cellIndex}`}
                    style={smallLabelStyle}
                  >
                    {columns[cellIndex] || `Column ${cellIndex + 1}`}
                  </label>
                  <input
                    id={`${blockId}-cell-${rowIndex}-${cellIndex}`}
                    type="text"
                    value={cell}
                    onChange={(e) =>
                      setCell(rowIndex, cellIndex, e.target.value)
                    }
                  />
                </div>
              ))}
              <button
                type="button"
                className="link-button--danger"
                onClick={() =>
                  onChange({
                    ...data,
                    rows: rows.filter((_, i) => i !== rowIndex),
                  })
                }
                aria-label={`Remove table row ${rowIndex + 1}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <AddButton
          onAdd={() =>
            onChange({ ...data, rows: [...rows, columns.map(() => "")] })
          }
          addLabel="Add row"
          disabled={rows.length >= BLOCK_LIMITS.tableRows}
        />
      </div>
    </div>
  );
}

function FeeScheduleFields({
  blockId,
  data,
  onChange,
}: {
  blockId: string;
  data: Extract<TemplateBlockData, { kind: "feeSchedule" }>;
  onChange: (data: TemplateBlockData) => void;
}) {
  const setItem = (index: number, patch: Partial<FeeScheduleItem>) => {
    onChange({
      ...data,
      items: data.items.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  };

  return (
    <div style={{ display: "grid", gap: "8px" }}>
      <ul style={listStyle}>
        {data.items.map((item, index) => (
          <li
            key={`${blockId}-fee-${index}`}
            style={{
              ...rowStyle,
              gridTemplateColumns:
                "minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto",
            }}
          >
            <div className="field">
              <label
                htmlFor={`${blockId}-fee-label-${index}`}
                style={smallLabelStyle}
              >
                Description
              </label>
              <input
                id={`${blockId}-fee-label-${index}`}
                type="text"
                value={item.label}
                onChange={(e) => setItem(index, { label: e.target.value })}
                placeholder="Deposit"
              />
            </div>
            <div className="field">
              <label
                htmlFor={`${blockId}-fee-due-${index}`}
                style={smallLabelStyle}
              >
                Due
              </label>
              <input
                id={`${blockId}-fee-due-${index}`}
                type="text"
                value={item.dueOn}
                onChange={(e) => setItem(index, { dueOn: e.target.value })}
                placeholder="On signing"
              />
            </div>
            <div className="field">
              <label
                htmlFor={`${blockId}-fee-amount-${index}`}
                style={smallLabelStyle}
              >
                Amount
              </label>
              <input
                id={`${blockId}-fee-amount-${index}`}
                type="text"
                value={item.amount}
                onChange={(e) => setItem(index, { amount: e.target.value })}
                placeholder="{{depositAmount}}"
              />
            </div>
            <button
              type="button"
              className="link-button--danger"
              onClick={() =>
                onChange({
                  ...data,
                  items: data.items.filter((_, i) => i !== index),
                })
              }
              aria-label={`Remove fee schedule row ${index + 1}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <AddButton
        onAdd={() =>
          onChange({
            ...data,
            items: [...data.items, { label: "", amount: "", dueOn: "" }],
          })
        }
        addLabel="Add fee row"
        disabled={data.items.length >= BLOCK_LIMITS.feeScheduleItems}
      />
    </div>
  );
}

function MilestoneListFields({
  blockId,
  data,
  onChange,
}: {
  blockId: string;
  data: Extract<TemplateBlockData, { kind: "milestoneList" }>;
  onChange: (data: TemplateBlockData) => void;
}) {
  const setItem = (index: number, patch: Partial<MilestoneListItem>) => {
    onChange({
      ...data,
      items: data.items.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  };

  return (
    <div style={{ display: "grid", gap: "8px" }}>
      <ul style={listStyle}>
        {data.items.map((item, index) => (
          <li
            key={`${blockId}-ms-${index}`}
            style={{
              ...rowStyle,
              gridTemplateColumns:
                "minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr) auto",
            }}
          >
            <div className="field">
              <label
                htmlFor={`${blockId}-ms-title-${index}`}
                style={smallLabelStyle}
              >
                Title
              </label>
              <input
                id={`${blockId}-ms-title-${index}`}
                type="text"
                value={item.title}
                onChange={(e) => setItem(index, { title: e.target.value })}
                placeholder="Discovery complete"
              />
            </div>
            <div className="field">
              <label
                htmlFor={`${blockId}-ms-detail-${index}`}
                style={smallLabelStyle}
              >
                Detail
              </label>
              <input
                id={`${blockId}-ms-detail-${index}`}
                type="text"
                value={item.detail}
                onChange={(e) => setItem(index, { detail: e.target.value })}
                placeholder="What the client receives"
              />
            </div>
            <div className="field">
              <label
                htmlFor={`${blockId}-ms-date-${index}`}
                style={smallLabelStyle}
              >
                Target
              </label>
              <input
                id={`${blockId}-ms-date-${index}`}
                type="text"
                value={item.targetDate}
                onChange={(e) => setItem(index, { targetDate: e.target.value })}
                placeholder="2 weeks after kickoff"
              />
            </div>
            <button
              type="button"
              className="link-button--danger"
              onClick={() =>
                onChange({
                  ...data,
                  items: data.items.filter((_, i) => i !== index),
                })
              }
              aria-label={`Remove milestone ${index + 1}`}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
      <AddButton
        onAdd={() =>
          onChange({
            ...data,
            items: [...data.items, { title: "", detail: "", targetDate: "" }],
          })
        }
        addLabel="Add milestone"
        disabled={data.items.length >= BLOCK_LIMITS.milestoneListItems}
      />
    </div>
  );
}

export function StructuredBlockFields({
  blockId,
  data,
  onChange,
}: StructuredBlockFieldsProps) {
  switch (data.kind) {
    case "table":
      return <TableFields blockId={blockId} data={data} onChange={onChange} />;
    case "feeSchedule":
      return (
        <FeeScheduleFields blockId={blockId} data={data} onChange={onChange} />
      );
    case "milestoneList":
      return (
        <MilestoneListFields
          blockId={blockId}
          data={data}
          onChange={onChange}
        />
      );
  }
}
