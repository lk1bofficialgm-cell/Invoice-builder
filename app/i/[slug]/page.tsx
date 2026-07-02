import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getDict, isLocale, type Locale } from "@/lib/i18n";
import { toInvoiceDocData } from "@/lib/serialize";
import { InvoiceDocument } from "@/components/invoice-document";

export const dynamic = "force-dynamic";

export default async function ShareInvoicePage({
  params,
  searchParams,
}: {
  params: { slug: string };
  searchParams: { pdf?: string };
}) {
  const [invoice, profile] = await Promise.all([
    prisma.invoice.findUnique({
      where: { shareSlug: params.slug },
      include: { client: true, items: true },
    }),
    getProfile(),
  ]);

  // The public invoice is rendered in the owner's configured language.
  const locale: Locale = isLocale(profile.language) ? profile.language : "en";
  const dict = getDict(locale);

  if (!invoice) notFound();

  const isPdf = searchParams.pdf === "1";

  return (
    <div className={isPdf ? "bg-white" : "min-h-screen bg-slate-100 py-8"}>
      {!isPdf && (
        <div className="no-print mx-auto mb-4 flex w-full max-w-[820px] justify-end px-4">
          <a
            href={`/api/pdf/${invoice.shareSlug}`}
            className="btn-primary"
            download
          >
            ⬇ {dict.share.downloadPdf}
          </a>
        </div>
      )}
      <div className={isPdf ? "" : "px-4"}>
        <InvoiceDocument
          invoice={toInvoiceDocData(invoice)}
          profile={profile}
          dict={dict}
          locale={locale}
        />
      </div>
    </div>
  );
}
