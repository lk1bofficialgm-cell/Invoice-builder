import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { toDateInputValue } from "@/lib/format";
import { InvoiceForm } from "@/components/invoice-form";

export const dynamic = "force-dynamic";

export default async function EditInvoicePage({
  params,
}: {
  params: { id: string };
}) {
  const { dict } = getServerDict();
  const [profile, clients, invoice] = await Promise.all([
    getProfile(),
    prisma.client.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, company: true },
    }),
    prisma.invoice.findUnique({
      where: { id: params.id },
      include: { items: { orderBy: { sortOrder: "asc" } } },
    }),
  ]);

  if (!invoice) notFound();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">
        {dict.invoices.edit} · {invoice.invoiceNumber}
      </h1>
      <InvoiceForm
        clients={clients}
        currency={profile.currency}
        defaultTemplate={profile.defaultTemplate}
        initial={{
          id: invoice.id,
          clientId: invoice.clientId,
          issueDate: toDateInputValue(invoice.issueDate),
          dueDate: toDateInputValue(invoice.dueDate),
          taxRate: invoice.taxRate,
          discountType: invoice.discountType,
          discountValue: invoice.discountValue,
          notes: invoice.notes ?? "",
          template: invoice.template,
          items: invoice.items.map((it) => ({
            description: it.description,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
          })),
        }}
      />
    </div>
  );
}
