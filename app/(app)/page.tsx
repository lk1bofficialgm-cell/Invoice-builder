import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { formatDate, formatMoney } from "@/lib/format";
import { effectiveStatus } from "@/lib/invoice";
import { StatusPill } from "@/components/status-pill";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { locale, dict } = getServerDict();
  const [profile, invoices] = await Promise.all([
    getProfile(),
    prisma.invoice.findMany({
      include: { client: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  let outstanding = 0;
  let paidThisMonth = 0;
  let overdueCount = 0;
  for (const inv of invoices) {
    const status = effectiveStatus(inv.status, inv.dueDate);
    if (status === "sent" || status === "overdue") outstanding += inv.total;
    if (status === "overdue") overdueCount += 1;
    if (inv.status === "paid" && inv.updatedAt >= monthStart)
      paidThisMonth += inv.total;
  }

  const recent = invoices.slice(0, 5);
  const needsSetup = !profile.businessName;

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">
          {dict.dashboard.title}
        </h1>
        <Link href="/invoices/new" className="btn-primary px-6 py-3 text-base">
          {dict.dashboard.newInvoice}
        </Link>
      </div>

      {needsSetup && (
        <div className="card border-indigo-200 bg-indigo-50/50 p-5">
          <h2 className="font-semibold text-indigo-900">
            {dict.dashboard.setupTitle}
          </h2>
          <p className="mt-1 text-sm text-indigo-800/80">
            {dict.dashboard.setupBody}
          </p>
          <Link
            href="/settings"
            className="mt-3 inline-block text-sm font-semibold text-indigo-700 underline"
          >
            {dict.dashboard.setupCta} →
          </Link>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {dict.dashboard.outstanding}
          </p>
          <p className="mt-2 text-3xl font-bold tracking-tight">
            {formatMoney(outstanding, profile.currency, locale)}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {dict.dashboard.paidThisMonth}
          </p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-emerald-600">
            {formatMoney(paidThisMonth, profile.currency, locale)}
          </p>
        </div>
        <div className="card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {dict.dashboard.overdueCount}
          </p>
          <p
            className={`mt-2 text-3xl font-bold tracking-tight ${
              overdueCount > 0 ? "text-red-600" : ""
            }`}
          >
            {overdueCount}
          </p>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="font-semibold">{dict.dashboard.recentInvoices}</h2>
          <Link
            href="/invoices"
            className="text-sm font-medium text-indigo-600 hover:underline"
          >
            {dict.dashboard.viewAll} →
          </Link>
        </div>
        {recent.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            {dict.dashboard.noInvoices}
          </p>
        ) : (
          <table className="w-full text-sm">
            <tbody>
              {recent.map((inv) => {
                const status = effectiveStatus(inv.status, inv.dueDate);
                return (
                  <tr
                    key={inv.id}
                    className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                  >
                    <td className="px-5 py-3">
                      <Link
                        href={`/invoices/${inv.id}`}
                        className="font-semibold text-indigo-600 hover:underline"
                      >
                        {inv.invoiceNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3">{inv.client.name}</td>
                    <td className="px-5 py-3 text-slate-500">
                      {formatDate(inv.dueDate, locale)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusPill status={status} label={dict.status[status]} />
                    </td>
                    <td className="px-5 py-3 text-right font-semibold">
                      {formatMoney(inv.total, profile.currency, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
