"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/require-auth";
import {
  STATUSES,
  TEMPLATES,
  computeTotals,
  generateShareSlug,
  nextInvoiceNumber,
  type ItemInput,
} from "@/lib/invoice";
import { round2 } from "@/lib/format";

export interface InvoicePayload {
  clientId: string;
  issueDate: string; // yyyy-mm-dd
  dueDate: string; // yyyy-mm-dd
  taxRate: number;
  discountType: "flat" | "percent";
  discountValue: number;
  notes?: string;
  template: string;
  status: "draft" | "sent";
  items: ItemInput[];
}

function validate(payload: InvoicePayload): string | null {
  if (!payload.clientId) return "validationClient";
  const items = payload.items.filter((it) => it.description.trim());
  if (items.length === 0) return "validationItems";
  return null;
}

function buildData(payload: InvoicePayload) {
  const items = payload.items
    .filter((it) => it.description.trim())
    .map((it, i) => ({
      description: it.description.trim(),
      quantity: round2(Number(it.quantity) || 0),
      unitPrice: round2(Number(it.unitPrice) || 0),
      amount: round2((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)),
      sortOrder: i,
    }));

  const taxRate = round2(Number(payload.taxRate) || 0);
  const discountValue = round2(Number(payload.discountValue) || 0);
  const discountType = payload.discountType === "percent" ? "percent" : "flat";
  const totals = computeTotals(items, taxRate, discountType, discountValue);

  return {
    items,
    invoice: {
      clientId: payload.clientId,
      issueDate: new Date(payload.issueDate),
      dueDate: new Date(payload.dueDate),
      status: payload.status === "sent" ? "sent" : "draft",
      taxRate,
      discountType,
      discountValue,
      notes: payload.notes?.trim() || null,
      template: (TEMPLATES as readonly string[]).includes(payload.template)
        ? payload.template
        : "modern",
      ...totals,
    },
  };
}

function revalidateInvoices(id?: string) {
  revalidatePath("/");
  revalidatePath("/invoices");
  if (id) revalidatePath(`/invoices/${id}`);
}

export async function createInvoice(payload: InvoicePayload) {
  await requireAuth();
  const error = validate(payload);
  if (error) return { ok: false as const, error };

  const { items, invoice } = buildData(payload);
  const created = await prisma.invoice.create({
    data: {
      ...invoice,
      invoiceNumber: await nextInvoiceNumber(),
      shareSlug: generateShareSlug(),
      items: { create: items },
    },
  });

  revalidateInvoices(created.id);
  return { ok: true as const, id: created.id };
}

export async function updateInvoice(id: string, payload: InvoicePayload) {
  await requireAuth();
  const error = validate(payload);
  if (error) return { ok: false as const, error };

  const { items, invoice } = buildData(payload);
  const existing = await prisma.invoice.findUniqueOrThrow({
    where: { id },
    select: { status: true },
  });

  await prisma.$transaction([
    prisma.invoiceItem.deleteMany({ where: { invoiceId: id } }),
    prisma.invoice.update({
      where: { id },
      data: {
        ...invoice,
        // Editing never demotes a paid/overdue invoice back to draft unless
        // the owner explicitly kept it as draft.
        status:
          existing.status === "draft" || payload.status === "sent"
            ? invoice.status
            : existing.status,
        items: { create: items },
      },
    }),
  ]);

  revalidateInvoices(id);
  return { ok: true as const, id };
}

export async function setInvoiceStatus(id: string, status: string) {
  await requireAuth();
  if (!(STATUSES as readonly string[]).includes(status)) {
    return { ok: false as const };
  }
  await prisma.invoice.update({ where: { id }, data: { status } });
  revalidateInvoices(id);
  return { ok: true as const };
}

export async function deleteInvoice(id: string) {
  await requireAuth();
  await prisma.invoice.delete({ where: { id } });
  revalidateInvoices();
  return { ok: true as const };
}
