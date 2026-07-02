import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getProfile } from "@/lib/profile";
import { getServerDict } from "@/lib/i18n/server";
import { formatDate, formatMoney } from "@/lib/format";
import { STATUSES, effectiveStatus } from "@/lib/invoice";
import { StatusPill } from "@/components/status-pill";

export const dynamic = "force-dynamic";

interface SearchParams {
  q?: string;
  status?: string;
  client?: string;
  from?: string;
  to?: string;
}

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const { locale, dict } = getServerDict();
  const { q, status, client, from, to } = searchParams;

  const where: any = {};
  if (q) {
    where.OR = [
      { invoiceNumber: { contains: q, mode: "insensitive" } },
      { client: { name: { contains: q, mode: "insensitive" } } },
      { client: { company: { contains: q, mode: "insensitive" } } },
    ];
  }
  if (status && (STATUSES as readonly string[]).includes(status)) {
    where.status = status;
  }
  if (client) where.clientId = client;
  if (from || to) {
    where.issueDate = {};
    if (from) where.issueDate.gte = new Date(from);
    if (to) where.issueDate.lte = new Date(`${to}T23:59:59.999Z`);
  }

  const [profile, invoices, clients] = await Promise.all([
    getProfile(),
    prisma.invoice.findMany({
      where,
      include: { client: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.client.findMany({ orderBy: { name: "asc" } }),
  ]);

  const hasFilters = Boolean(q || status || client || from || to);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">
          {dict.invoices.title}
        </h1>
        <Link href="/invoices/new" className="btn-primary">
          {dict.invoices.new}
        </Link>
      </div>

      <form className="card flex flex-wrap items-end gap-3 p-4" method="GET">
        <div className="min-w-48 flex-1">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={dict.invoices.searchPlaceholder}
            className="input"
          />
        </div>
        <select name="status" defaultValue={status ?? ""} className="input w-40">
          <option value="">{dict.invoices.allStatuses}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {dict.status[s]}
            </option>
          ))}
        </select>
        <select name="client" defaultValue={client ?? ""} className="input w-48">
          <option value="">{dict.invoices.allClients}</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <div>
          <label className="label">{dict.invoices.from}</label>
          <input type="date" name="from" defaultValue={from} className="input" />
        </div>
        <div>
          <label className="label">{dict.invoices.to}</label>
          <input type="date" name="to" defaultValue={to} className="input" />
        </div>
        <button type="submit" className="btn-secondary">
          🔍
        </button>
        {hasFilters && (
          <Link href="/invoices" className="btn-secondary">
            {dict.invoices.clearFilters}
          </Link>
        )}
      </form>

      <div className="card overflow-x-auto">
        {invoices.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            {dict.invoices.empty}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">{dict.invoices.number}</th>
                <th className="px-5 py-3">{dict.invoices.client}</th>
                <th className="px-5 py-3">{dict.invoices.issueDate}</th>
                <th className="px-5 py-3">{dict.invoices.dueDate}</th>
                <th className="px-5 py-3">{dict.invoices.status}</th>
                <th className="px-5 py-3 text-right">{dict.invoices.total}</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const st = effectiveStatus(inv.status, inv.dueDate);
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
                      {formatDate(inv.issueDate, locale)}
                    </td>
                    <td className="px-5 py-3 text-slate-500">
                      {formatDate(inv.dueDate, locale)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusPill status={st} label={dict.status[st]} />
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
