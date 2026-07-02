import { prisma } from "@/lib/prisma";
import { getServerDict } from "@/lib/i18n/server";
import { ClientManager } from "@/components/client-manager";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const { dict } = getServerDict();
  const clients = await prisma.client.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { invoices: true } } },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">
        {dict.clients.title}
      </h1>
      <ClientManager
        clients={clients.map((c) => ({
          id: c.id,
          name: c.name,
          company: c.company,
          email: c.email,
          phone: c.phone,
          address: c.address,
          notes: c.notes,
          invoiceCount: c._count.invoices,
        }))}
      />
    </div>
  );
}
