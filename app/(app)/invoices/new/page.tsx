import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { InvoiceForm } from "@/components/invoice-form";

export const dynamic = "force-dynamic";

export default async function NewInvoicePage() {
  const { dict } = getServerDict();
  const [profile, clients] = await Promise.all([
    getProfile(),
    prisma.client.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, company: true },
    }),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">{dict.invoices.new}</h1>
      <InvoiceForm
        clients={clients}
        currency={profile.currency}
        defaultTemplate={profile.defaultTemplate}
      />
    </div>
  );
}
