import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { toInvoiceDocData } from "@/lib/serialize";
import { InvoiceDocument } from "@/components/invoice-document";
import { InvoiceActions } from "@/components/invoice-actions";

export const dynamic = "force-dynamic";

export default async function InvoiceDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const { locale, dict } = getServerDict();
  const [profile, invoice] = await Promise.all([
    getProfile(),
    prisma.invoice.findUnique({
      where: { id: params.id },
      include: { client: true, items: true },
    }),
  ]);

  if (!invoice) notFound();

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link
          href="/invoices"
          className="text-sm font-medium text-slate-500 hover:text-slate-900"
        >
          ← {dict.common.back}
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          {invoice.invoiceNumber}
        </h1>
      </div>

      <InvoiceActions
        id={invoice.id}
        shareSlug={invoice.shareSlug}
        status={invoice.status}
      />

      <div>
        <p className="label">{dict.detail.preview}</p>
        <div className="rounded-xl border border-slate-200 bg-slate-100 p-4 sm:p-8">
          <InvoiceDocument
            invoice={toInvoiceDocData(invoice)}
            profile={profile}
            dict={dict}
            locale={locale}
          />
        </div>
      </div>
    </div>
  );
}
