"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/require-auth";

export interface ClientInput {
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  address?: string;
  notes?: string;
}

function clean(input: ClientInput) {
  return {
    name: input.name.trim(),
    company: input.company?.trim() || null,
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    address: input.address?.trim() || null,
    notes: input.notes?.trim() || null,
  };
}

export async function saveClient(input: ClientInput & { id?: string }) {
  await requireAuth();
  if (!input.name.trim()) {
    return { ok: false as const, error: "nameRequired" as const };
  }

  const data = clean(input);
  const client = input.id
    ? await prisma.client.update({ where: { id: input.id }, data })
    : await prisma.client.create({ data });

  revalidatePath("/clients");
  revalidatePath("/invoices/new");
  return { ok: true as const, client };
}

export async function deleteClient(id: string) {
  await requireAuth();

  const invoiceCount = await prisma.invoice.count({ where: { clientId: id } });
  if (invoiceCount > 0) {
    return { ok: false as const, error: "hasInvoices" as const };
  }

  await prisma.client.delete({ where: { id } });
  revalidatePath("/clients");
  return { ok: true as const };
}
