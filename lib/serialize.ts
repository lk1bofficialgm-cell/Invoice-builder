import type { Client, Invoice, InvoiceItem } from "@prisma/client";
import { effectiveStatus } from "./invoice";
import type { InvoiceDocData } from "@/components/invoice-document";

export function toInvoiceDocData(
  invoice: Invoice & { client: Client; items: InvoiceItem[] }
): InvoiceDocData {
  return {
    invoiceNumber: invoice.invoiceNumber,
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    status: effectiveStatus(invoice.status, invoice.dueDate),
    subtotal: invoice.subtotal,
    taxRate: invoice.taxRate,
    taxAmount: invoice.taxAmount,
    discount: invoice.discount,
    total: invoice.total,
    notes: invoice.notes,
    template: invoice.template,
    client: {
      name: invoice.client.name,
      company: invoice.client.company,
      email: invoice.client.email,
      phone: invoice.client.phone,
      address: invoice.client.address,
    },
    items: invoice.items
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((it) => ({
        id: it.id,
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        amount: it.amount,
      })),
  };
}
