import type { ReactNode } from "react";

import { feeScheduleTotalCents, formatFeeAmount } from "@/lib/contracts/fees";
import type { TemplateBlock, TypedFeeSchedule } from "@/lib/contracts/types";
import { isTypedFeeSchedule } from "@/lib/contracts/types";

/** Typed fee rows and their total, as the PDF prints them. */
function FeeRows({ data }: { data: TypedFeeSchedule }) {
  return (
    <tbody>
      {data.items.map((item, i) => (
        <tr key={i}>
          <td data-label="Item">{withVariables(item.label)}</td>
          <td data-label="When">{withVariables(item.dueOn)}</td>
          <td data-label="Amount">
            <span className="tab">{formatFeeAmount(item.amountCents, data.currency)}</span>
          </td>
        </tr>
      ))}
      <tr className="ac-fee-total">
        <td data-label="Item">Total</td>
        <td data-label="When" />
        <td data-label="Amount">
          <span className="tab">
            {formatFeeAmount(feeScheduleTotalCents(data.items), data.currency)}
          </span>
        </td>
      </tr>
    </tbody>
  );
}

/** Splits text on {{key}} (the PDF renderer's pattern) and shows keys as pills. */
function withVariables(text: string): ReactNode[] {
  return text.split(/(\{\{\w+\}\})/g).map((part, index) =>
    /^\{\{\w+\}\}$/.test(part) ? (
      <span key={index} className="pill pill--blue">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/**
 * A17 preview of a published version's blocks. Mirrors the order and content
 * of `lib/pdf/contract-pdf.tsx`; variables stay as {{key}} pills.
 */
export function TemplatePreview({ blocks }: { blocks: TemplateBlock[] }) {
  if (blocks.length === 0) {
    return <p className="muted">This version has no content blocks.</p>;
  }
  return (
    <div className="ac-preview">
      {blocks.map((block) => {
        switch (block.type) {
          case "heading":
            return (
              <p key={block.id} className="ac-preview__h">
                {withVariables(block.content)}
              </p>
            );
          case "paragraph":
            return <p key={block.id}>{withVariables(block.content)}</p>;
          case "clause":
            return (
              <p key={block.id} className="ac-preview__clause">
                {withVariables(block.content)}
              </p>
            );
          case "variable":
            return (
              <p key={block.id}>
                <span className="pill pill--blue">{`{{${block.content.trim()}}}`}</span>
              </p>
            );
          case "table": {
            if (block.data?.kind !== "table") return null;
            const { columns, rows } = block.data;
            return (
              <div key={block.id}>
                {block.content ? (
                  <p className="ac-preview__cap">{withVariables(block.content)}</p>
                ) : null}
                <table className="tbl">
                  <thead>
                    <tr>
                      {columns.map((column, i) => (
                        <th key={i} scope="col">
                          {column}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row, r) => (
                      <tr key={r}>
                        {row.map((cell, c) => (
                          <td key={c} data-label={columns[c] ?? ""}>
                            {withVariables(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          case "feeSchedule": {
            if (block.data?.kind !== "feeSchedule") return null;
            return (
              <div key={block.id}>
                <p className="ac-preview__cap">
                  {block.content ? withVariables(block.content) : "Fee schedule"}
                </p>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col">When</th>
                      <th scope="col">Amount</th>
                    </tr>
                  </thead>
                  {isTypedFeeSchedule(block.data) ? (
                    <FeeRows data={block.data} />
                  ) : (
                    // Text amounts from before amounts were typed.
                    <tbody>
                      {block.data.items.map((item, i) => (
                        <tr key={i}>
                          <td data-label="Item">{withVariables(item.label)}</td>
                          <td data-label="When">{withVariables(item.dueOn)}</td>
                          <td data-label="Amount">{withVariables(item.amount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  )}
                </table>
              </div>
            );
          }
          case "milestoneList": {
            if (block.data?.kind !== "milestoneList") return null;
            return (
              <div key={block.id}>
                <p className="ac-preview__cap">
                  {block.content ? withVariables(block.content) : "Milestones"}
                </p>
                <ol>
                  {block.data.items.map((item, i) => (
                    <li key={i}>
                      <strong>{withVariables(item.title)}</strong>
                      {item.detail ? <> {withVariables(item.detail)}</> : null}
                      {item.targetDate ? (
                        <span className="lbl"> Target: {withVariables(item.targetDate)}</span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            );
          }
          case "signature":
            return (
              <p key={block.id} className="muted">
                {block.content ? withVariables(block.content) : "Signature"}
              </p>
            );
        }
      })}
    </div>
  );
}
