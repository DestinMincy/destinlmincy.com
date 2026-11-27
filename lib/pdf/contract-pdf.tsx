import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";

import { feeScheduleTotalCents, formatFeeAmount } from "@/lib/contracts/fees";
import type { TemplateBlock, TemplateSnapshot } from "@/lib/contracts/types";
import { isTypedFeeSchedule } from "@/lib/contracts/types";

// Built-in PDF fonts don't need registration; this comment keeps the Font import
// available for custom fonts if added later.

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 11,
    paddingTop: 60,
    paddingBottom: 60,
    paddingHorizontal: 70,
    color: "#1a1a1a",
    lineHeight: 1.6,
  },
  header: {
    marginBottom: 36,
    borderBottomWidth: 2,
    borderBottomColor: "#2675e9",
    paddingBottom: 12,
  },
  headerTitle: {
    fontSize: 9,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    color: "#2675e9",
    marginBottom: 4,
  },
  heading: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    marginTop: 20,
    marginBottom: 8,
    color: "#111827",
  },
  paragraph: {
    marginBottom: 10,
  },
  clause: {
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: "#e5e7eb",
    paddingLeft: 12,
  },
  variable: {
    fontFamily: "Helvetica-Bold",
    color: "#1d4ed8",
  },
  blockCaption: {
    fontFamily: "Helvetica-Bold",
    fontSize: 11,
    marginTop: 16,
    marginBottom: 6,
  },
  table: {
    marginBottom: 12,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: "#d1d5db",
  },
  tableRow: {
    flexDirection: "row",
  },
  tableCell: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#d1d5db",
    paddingVertical: 5,
    paddingHorizontal: 7,
    fontSize: 10,
  },
  tableHeadCell: {
    fontFamily: "Helvetica-Bold",
    backgroundColor: "#f3f4f6",
  },
  scheduleRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
    paddingVertical: 6,
  },
  scheduleLabel: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    fontSize: 10,
    paddingRight: 8,
  },
  scheduleDue: {
    width: 150,
    fontSize: 10,
    color: "#4b5563",
  },
  scheduleAmount: {
    width: 90,
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    textAlign: "right",
  },
  scheduleTotalRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#374151",
    paddingVertical: 6,
    marginBottom: 12,
  },
  scheduleTotalLabel: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    paddingRight: 8,
  },
  milestoneItem: {
    flexDirection: "row",
    marginBottom: 8,
  },
  milestoneMarker: {
    width: 18,
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    color: "#2675e9",
  },
  milestoneBody: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
  },
  milestoneTitle: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
  },
  milestoneDetail: {
    fontSize: 10,
    color: "#4b5563",
  },
  milestoneDate: {
    fontSize: 9,
    color: "#6b7280",
    marginTop: 1,
  },
  signatureBlock: {
    marginTop: 30,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#d1d5db",
  },
  signatureLine: {
    borderBottomWidth: 1,
    borderBottomColor: "#374151",
    marginTop: 40,
    marginBottom: 6,
    width: 240,
  },
  signatureLabel: {
    fontSize: 9,
    color: "#6b7280",
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 8,
  },
  metaFooter: {
    position: "absolute",
    bottom: 30,
    left: 70,
    right: 70,
    fontSize: 8,
    color: "#9ca3af",
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

interface ContractPdfProps {
  /** The contract title, printed as the document heading. */
  title: string;
  snapshot: TemplateSnapshot;
  fieldValues: Record<string, string>;
  signerEmail: string;
  generatedAt: string;
}

function renderBlock(
  block: TemplateBlock,
  fieldValues: Record<string, string>,
  index: number,
) {
  const resolveVariables = (text: string) => {
    return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => valueOf(key));
  };
  // Own keys only: a key such as "constructor" must not read the prototype.
  const valueOf = (key: string) =>
    Object.hasOwn(fieldValues, key) ? fieldValues[key] : `[${key}]`;

  switch (block.type) {
    case "heading":
      return (
        <Text key={block.id ?? index} style={styles.heading}>
          {resolveVariables(block.content)}
        </Text>
      );
    case "paragraph":
      return (
        <Text key={block.id ?? index} style={styles.paragraph}>
          {resolveVariables(block.content)}
        </Text>
      );
    case "clause":
      return (
        <View key={block.id ?? index} style={styles.clause}>
          <Text style={styles.paragraph}>
            {resolveVariables(block.content)}
          </Text>
        </View>
      );
    case "variable":
      return (
        <Text key={block.id ?? index} style={styles.variable}>
          {valueOf(block.content.trim())}
        </Text>
      );
    case "table": {
      if (block.data?.kind !== "table") return null;
      const { columns, rows } = block.data;
      // Each row stays whole, but the table itself breaks across pages: a
      // table held in one unbreakable block loses the rows past the page edge.
      return (
        <View key={block.id ?? index}>
          {block.content ? (
            <Text style={styles.blockCaption}>
              {resolveVariables(block.content)}
            </Text>
          ) : null}
          <View style={styles.table}>
            <View style={styles.tableRow} wrap={false}>
              {columns.map((column, columnIndex) => (
                <Text
                  key={columnIndex}
                  style={[styles.tableCell, styles.tableHeadCell]}
                >
                  {resolveVariables(column)}
                </Text>
              ))}
            </View>
            {rows.map((row, rowIndex) => (
              <View key={rowIndex} style={styles.tableRow} wrap={false}>
                {row.map((cell, cellIndex) => (
                  <Text key={cellIndex} style={styles.tableCell}>
                    {resolveVariables(cell)}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </View>
      );
    }
    case "feeSchedule": {
      if (block.data?.kind !== "feeSchedule") return null;
      if (isTypedFeeSchedule(block.data)) {
        // Real money: each amount is formatted from cents and the schedule
        // ends with its computed total.
        const { currency, items } = block.data;
        return (
          <View key={block.id ?? index}>
            <Text style={styles.blockCaption}>
              {resolveVariables(block.content) || "Fee schedule"}
            </Text>
            {items.map((item, itemIndex) => (
              <View key={itemIndex} style={styles.scheduleRow} wrap={false}>
                <Text style={styles.scheduleLabel}>
                  {resolveVariables(item.label)}
                </Text>
                <Text style={styles.scheduleDue}>
                  {resolveVariables(item.dueOn)}
                </Text>
                <Text style={styles.scheduleAmount}>
                  {formatFeeAmount(item.amountCents, currency)}
                </Text>
              </View>
            ))}
            <View style={styles.scheduleTotalRow} wrap={false}>
              <Text style={styles.scheduleTotalLabel}>Total</Text>
              <Text style={styles.scheduleAmount}>
                {formatFeeAmount(feeScheduleTotalCents(items), currency)}
              </Text>
            </View>
          </View>
        );
      }
      // A schedule saved before amounts were typed: text amounts, which may
      // hold a {{variable}}, rendered exactly as before and never totalled.
      return (
        <View key={block.id ?? index}>
          <Text style={styles.blockCaption}>
            {resolveVariables(block.content) || "Fee schedule"}
          </Text>
          {block.data.items.map((item, itemIndex) => (
            <View key={itemIndex} style={styles.scheduleRow} wrap={false}>
              <Text style={styles.scheduleLabel}>
                {resolveVariables(item.label)}
              </Text>
              <Text style={styles.scheduleDue}>
                {resolveVariables(item.dueOn)}
              </Text>
              <Text style={styles.scheduleAmount}>
                {resolveVariables(item.amount)}
              </Text>
            </View>
          ))}
        </View>
      );
    }
    case "milestoneList": {
      if (block.data?.kind !== "milestoneList") return null;
      return (
        <View key={block.id ?? index}>
          <Text style={styles.blockCaption}>
            {resolveVariables(block.content) || "Milestones"}
          </Text>
          {block.data.items.map((item, itemIndex) => (
            <View key={itemIndex} style={styles.milestoneItem} wrap={false}>
              <Text style={styles.milestoneMarker}>
                {`${itemIndex + 1}.`}
              </Text>
              <View style={styles.milestoneBody}>
                <Text style={styles.milestoneTitle}>
                  {resolveVariables(item.title)}
                </Text>
                {item.detail ? (
                  <Text style={styles.milestoneDetail}>
                    {resolveVariables(item.detail)}
                  </Text>
                ) : null}
                {item.targetDate ? (
                  <Text style={styles.milestoneDate}>
                    Target: {resolveVariables(item.targetDate)}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      );
    }
    case "signature":
      return (
        <View key={block.id ?? index} style={styles.signatureBlock}>
          <Text style={{ fontSize: 9, color: "#6b7280", marginBottom: 16 }}>
            {resolveVariables(block.content) || "Signature"}
          </Text>
          <View style={styles.signatureRow}>
            <View>
              <View style={styles.signatureLine} />
              <Text style={styles.signatureLabel}>Client signature</Text>
            </View>
            <View>
              <View style={styles.signatureLine} />
              <Text style={styles.signatureLabel}>Date</Text>
            </View>
          </View>
          <View style={[styles.signatureRow, { marginTop: 24 }]}>
            <View>
              <View style={styles.signatureLine} />
              <Text style={styles.signatureLabel}>Admin signature</Text>
            </View>
            <View>
              <View style={styles.signatureLine} />
              <Text style={styles.signatureLabel}>Date</Text>
            </View>
          </View>
        </View>
      );
    default:
      return null;
  }
}

export function ContractPdf({
  title,
  snapshot,
  fieldValues,
  signerEmail,
  generatedAt,
}: ContractPdfProps) {
  return (
    <Document
      title={title}
      author="ELATUM"
      subject={`Contract for ${signerEmail}`}
    >
      <Page size="LETTER" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Contract</Text>
          <Text style={{ fontSize: 20, fontFamily: "Helvetica-Bold" }}>
            {title}
          </Text>
        </View>

        {snapshot.blocks.map((block, i) =>
          renderBlock(block, fieldValues, i),
        )}

        <View
          style={styles.metaFooter}
          fixed
        >
          <Text>Generated {generatedAt}</Text>
          <Text
            render={({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) =>
              `Page ${pageNumber} of ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
