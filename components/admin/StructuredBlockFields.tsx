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
 *
 * Rows render as a `.tbl` (A18), which collapses to one card per row on
 * phone; each input carries its own aria-label.
 */

interface StructuredBlockFieldsProps {
  blockId: string;
  data: TemplateBlockData;
  onChange: (data: TemplateBlockData) => void;
}

function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      className="btn btn--sm btn--quiet ac-remove"
      onClick={onClick}
      aria-label={label}
    >
      Remove
    </button>
  );
}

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
    <button
      type="button"
      className="btn btn--sm btn--quiet"
      onClick={onAdd}
      disabled={disabled}
    >
      {addLabel}
    </button>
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

  return (
    <div className="ac-struct">
      <p className="lbl">Columns</p>
      <div className="ac-cols">
        {columns.map((column, index) => (
          <div className="field" key={`${blockId}-col-${index}`}>
            <label htmlFor={`${blockId}-col-${index}`} className="lbl">
              Column {index + 1}
            </label>
            <input
              id={`${blockId}-col-${index}`}
              className="input"
              type="text"
              value={column}
              onChange={(e) => setColumn(index, e.target.value)}
              placeholder="Header"
            />
          </div>
        ))}
      </div>
      <div className="ac-struct__btns">
        <AddButton
          onAdd={addColumn}
          addLabel="Add column"
          disabled={columns.length >= BLOCK_LIMITS.tableColumns}
        />
        <button
          type="button"
          className="btn btn--sm btn--quiet ac-remove"
          onClick={removeLastColumn}
          disabled={columns.length <= 1}
          aria-label="Remove the last table column"
        >
          Remove column
        </button>
      </div>

      <table className="tbl">
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th scope="col" key={index}>
                {column || `Column ${index + 1}`}
              </th>
            ))}
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={`${blockId}-row-${rowIndex}`}>
              {row.map((cell, cellIndex) => {
                const name = columns[cellIndex] || `Column ${cellIndex + 1}`;
                return (
                  <td key={cellIndex} data-label={name}>
                    <input
                      id={`${blockId}-cell-${rowIndex}-${cellIndex}`}
                      className="input"
                      type="text"
                      aria-label={`${name}, row ${rowIndex + 1}`}
                      value={cell}
                      onChange={(e) =>
                        setCell(rowIndex, cellIndex, e.target.value)
                      }
                    />
                  </td>
                );
              })}
              <td data-label="" className="ac-struct__x">
                <RemoveButton
                  onClick={() =>
                    onChange({
                      ...data,
                      rows: rows.filter((_, i) => i !== rowIndex),
                    })
                  }
                  label={`Remove table row ${rowIndex + 1}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ac-struct__btns">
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
    <div className="ac-struct">
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">Label</th>
            <th scope="col">When</th>
            <th scope="col">Amount</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, index) => (
            <tr key={`${blockId}-fee-${index}`}>
              <td data-label="Label">
                <input
                  id={`${blockId}-fee-label-${index}`}
                  className="input"
                  type="text"
                  aria-label={`Label, row ${index + 1}`}
                  value={item.label}
                  onChange={(e) => setItem(index, { label: e.target.value })}
                  placeholder="Deposit"
                />
              </td>
              <td data-label="When">
                <input
                  id={`${blockId}-fee-due-${index}`}
                  className="input"
                  type="text"
                  aria-label={`When, row ${index + 1}`}
                  value={item.dueOn}
                  onChange={(e) => setItem(index, { dueOn: e.target.value })}
                  placeholder="On signing"
                />
              </td>
              <td data-label="Amount">
                <input
                  id={`${blockId}-fee-amount-${index}`}
                  className="input"
                  type="text"
                  aria-label={`Amount, row ${index + 1}`}
                  value={item.amount}
                  onChange={(e) => setItem(index, { amount: e.target.value })}
                  placeholder="{{depositAmount}}"
                />
              </td>
              <td data-label="" className="ac-struct__x">
                <RemoveButton
                  onClick={() =>
                    onChange({
                      ...data,
                      items: data.items.filter((_, i) => i !== index),
                    })
                  }
                  label={`Remove fee schedule row ${index + 1}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ac-struct__btns">
        <AddButton
          onAdd={() =>
            onChange({
              ...data,
              items: [...data.items, { label: "", amount: "", dueOn: "" }],
            })
          }
          addLabel="Add row"
          disabled={data.items.length >= BLOCK_LIMITS.feeScheduleItems}
        />
      </div>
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
    <div className="ac-struct">
      <table className="tbl">
        <thead>
          <tr>
            <th scope="col">Title</th>
            <th scope="col">Detail</th>
            <th scope="col">Target</th>
            <th scope="col">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((item, index) => (
            <tr key={`${blockId}-ms-${index}`}>
              <td data-label="Title">
                <input
                  id={`${blockId}-ms-title-${index}`}
                  className="input"
                  type="text"
                  aria-label={`Title, milestone ${index + 1}`}
                  value={item.title}
                  onChange={(e) => setItem(index, { title: e.target.value })}
                  placeholder="Discovery complete"
                />
              </td>
              <td data-label="Detail">
                <input
                  id={`${blockId}-ms-detail-${index}`}
                  className="input"
                  type="text"
                  aria-label={`Detail, milestone ${index + 1}`}
                  value={item.detail}
                  onChange={(e) => setItem(index, { detail: e.target.value })}
                  placeholder="What the client receives"
                />
              </td>
              <td data-label="Target">
                <input
                  id={`${blockId}-ms-date-${index}`}
                  className="input"
                  type="text"
                  aria-label={`Target, milestone ${index + 1}`}
                  value={item.targetDate}
                  onChange={(e) => setItem(index, { targetDate: e.target.value })}
                  placeholder="2 weeks after kickoff"
                />
              </td>
              <td data-label="" className="ac-struct__x">
                <RemoveButton
                  onClick={() =>
                    onChange({
                      ...data,
                      items: data.items.filter((_, i) => i !== index),
                    })
                  }
                  label={`Remove milestone ${index + 1}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ac-struct__btns">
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
