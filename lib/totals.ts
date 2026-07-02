import { round2 } from "./format";

export const STATUSES = ["draft", "sent", "paid", "overdue"] as const;
export type InvoiceStatus = (typeof STATUSES)[number];

export const TEMPLATES = ["modern", "classic", "bold"] as const;
export type TemplateId = (typeof TEMPLATES)[number];

export interface ItemInput {
  description: string;
  quantity: number;
  unitPrice: number;
}

export function computeTotals(
  items: ItemInput[],
  taxRate: number,
  discountType: string,
  discountValue: number
) {
  const subtotal = round2(
    items.reduce((sum, it) => sum + round2(it.quantity * it.unitPrice), 0)
  );
  const discount = round2(
    discountType === "percent"
      ? (subtotal * discountValue) / 100
      : discountValue
  );
  const taxable = Math.max(subtotal - discount, 0);
  const taxAmount = round2((taxable * taxRate) / 100);
  const total = round2(taxable + taxAmount);
  return { subtotal, discount, taxAmount, total };
}

/** An invoice still marked "sent" past its due date is effectively overdue. */
export function effectiveStatus(status: string, dueDate: Date): InvoiceStatus {
  if (status === "sent" && dueDate.getTime() < Date.now()) return "overdue";
  return (STATUSES.includes(status as InvoiceStatus)
    ? status
    : "draft") as InvoiceStatus;
}
