/* eslint-disable @next/next/no-img-element */
import type { Dict, Locale } from "@/lib/i18n";
import type { ProfileData } from "@/lib/profile";
import { formatDate, formatMoney } from "@/lib/format";
import type { InvoiceStatus } from "@/lib/invoice";

export interface InvoiceDocData {
  invoiceNumber: string;
  issueDate: Date;
  dueDate: Date;
  status: InvoiceStatus;
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discount: number;
  total: number;
  notes: string | null;
  template: string;
  client: {
    name: string;
    company: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  items: {
    id: string;
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }[];
}

const STATUS_COLORS: Record<InvoiceStatus, { bg: string; text: string }> = {
  draft: { bg: "#f1f5f9", text: "#475569" },
  sent: { bg: "#eff6ff", text: "#1d4ed8" },
  paid: { bg: "#ecfdf5", text: "#047857" },
  overdue: { bg: "#fef2f2", text: "#b91c1c" },
};

function tint(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `rgba(79, 70, 229, ${alpha})`;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function InvoiceDocument({
  invoice,
  profile,
  dict,
  locale,
}: {
  invoice: InvoiceDocData;
  profile: ProfileData;
  dict: Dict;
  locale: Locale;
}) {
  const t = dict.invoiceDoc;
  const brand = profile.brandColor || "#4f46e5";
  const template = invoice.template;
  const isClassic = template === "classic";
  const isBold = template === "bold";
  const statusColor = STATUS_COLORS[invoice.status];
  const money = (n: number) => formatMoney(n, profile.currency, locale);

  const serif = isClassic ? { fontFamily: "Georgia, 'Times New Roman', serif" } : {};

  const businessLines = [
    profile.address,
    [profile.phone, profile.email].filter(Boolean).join(" · "),
    profile.website,
  ].filter(Boolean) as string[];

  const header = (
    <div
      className={`flex items-start justify-between gap-6 ${
        isBold ? "p-10 text-white" : "px-10 pt-10"
      }`}
      style={isBold ? { backgroundColor: brand } : undefined}
    >
      <div>
        {profile.logoUrl && (
          <img
            src={profile.logoUrl}
            alt={profile.businessName}
            className={`mb-4 max-h-16 w-auto object-contain object-left ${
              isBold ? "rounded bg-white/95 p-1.5" : ""
            }`}
          />
        )}
        <div className="text-xl font-bold tracking-tight" style={serif}>
          {profile.businessName}
        </div>
        <div
          className={`mt-1 whitespace-pre-line text-xs leading-relaxed ${
            isBold ? "text-white/85" : "text-slate-500"
          }`}
        >
          {businessLines.join("\n")}
        </div>
      </div>
      <div className="text-right">
        <div
          className={`text-3xl font-bold uppercase tracking-widest ${
            isBold ? "text-white" : ""
          }`}
          style={isBold ? serif : { color: isClassic ? "#0f172a" : brand, ...serif }}
        >
          {t.invoice}
        </div>
        <div
          className={`mt-1 text-sm font-semibold ${
            isBold ? "text-white/90" : "text-slate-700"
          }`}
        >
          {invoice.invoiceNumber}
        </div>
        <div className="mt-4 space-y-1 text-xs">
          <div>
            <span className={isBold ? "text-white/70" : "text-slate-500"}>
              {t.issueDate}:{" "}
            </span>
            <span className="font-semibold">
              {formatDate(invoice.issueDate, locale)}
            </span>
          </div>
          <div>
            <span className={isBold ? "text-white/70" : "text-slate-500"}>
              {t.dueDate}:{" "}
            </span>
            <span className="font-semibold">
              {formatDate(invoice.dueDate, locale)}
            </span>
          </div>
        </div>
        <span
          className="mt-4 inline-block rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide"
          style={
            isBold
              ? { backgroundColor: "rgba(255,255,255,0.95)", color: brand }
              : { backgroundColor: statusColor.bg, color: statusColor.text }
          }
        >
          {dict.status[invoice.status]}
        </span>
      </div>
    </div>
  );

  return (
    <div
      className="mx-auto w-full max-w-[820px] overflow-hidden bg-white text-slate-900 shadow-sm print:shadow-none"
      style={{ ...serif, borderRadius: isBold ? 0 : undefined }}
    >
      {header}

      {/* Header rule in brand color */}
      {!isBold && (
        <div className="px-10">
          <div
            className="mt-6"
            style={{
              borderBottom: isClassic
                ? `3px double ${brand}`
                : `2px solid ${brand}`,
            }}
          />
        </div>
      )}

      {/* Bill to */}
      <div className="px-10 pt-8">
        <div
          className="text-xs font-bold uppercase tracking-widest"
          style={{ color: isClassic ? "#334155" : brand }}
        >
          {t.billTo}
        </div>
        <div
          className="mt-2 inline-block rounded-lg text-sm leading-relaxed"
          style={
            isClassic
              ? {}
              : { backgroundColor: tint(brand, 0.05), padding: "12px 16px" }
          }
        >
          <div className="font-bold">{invoice.client.name}</div>
          {invoice.client.company && <div>{invoice.client.company}</div>}
          {invoice.client.address && (
            <div className="whitespace-pre-line text-slate-600">
              {invoice.client.address}
            </div>
          )}
          {(invoice.client.email || invoice.client.phone) && (
            <div className="text-slate-600">
              {[invoice.client.email, invoice.client.phone]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}
        </div>
      </div>

      {/* Line items */}
      <div className="px-10 pt-8">
        <table className="w-full text-sm">
          <thead>
            <tr
              className="text-left text-xs font-bold uppercase tracking-wider"
              style={
                isClassic
                  ? {
                      borderTop: "1px solid #0f172a",
                      borderBottom: "1px solid #0f172a",
                      color: "#0f172a",
                    }
                  : isBold
                    ? { backgroundColor: brand, color: "white" }
                    : { borderBottom: `1px solid ${brand}`, color: "#475569" }
              }
            >
              <th className="px-3 py-2.5">{t.description}</th>
              <th className="w-20 px-3 py-2.5 text-right">{t.quantity}</th>
              <th className="w-32 px-3 py-2.5 text-right">{t.unitPrice}</th>
              <th className="w-32 px-3 py-2.5 text-right">{t.amount}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.items.map((item, i) => (
              <tr
                key={item.id}
                style={{
                  backgroundColor:
                    i % 2 === 1
                      ? isBold
                        ? tint(brand, 0.05)
                        : "#f8fafc"
                      : undefined,
                  borderBottom: isClassic ? "1px solid #e2e8f0" : undefined,
                }}
              >
                <td className="px-3 py-3">{item.description}</td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {item.quantity}
                </td>
                <td className="px-3 py-3 text-right tabular-nums">
                  {money(item.unitPrice)}
                </td>
                <td className="px-3 py-3 text-right font-semibold tabular-nums">
                  {money(item.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals */}
      <div className="flex justify-end px-10 pt-6">
        <div className="w-72 space-y-2 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>{t.subtotal}</span>
            <span className="tabular-nums">{money(invoice.subtotal)}</span>
          </div>
          {invoice.discount > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>{t.discount}</span>
              <span className="tabular-nums">−{money(invoice.discount)}</span>
            </div>
          )}
          {invoice.taxAmount > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>
                {t.tax} ({invoice.taxRate}%)
              </span>
              <span className="tabular-nums">{money(invoice.taxAmount)}</span>
            </div>
          )}
          <div
            className={`flex justify-between px-3 py-2.5 text-base font-bold ${
              isClassic ? "" : "rounded-lg"
            }`}
            style={
              isClassic
                ? { borderTop: `2px solid ${brand}`, color: "#0f172a" }
                : {
                    backgroundColor: tint(brand, isBold ? 1 : 0.08),
                    color: isBold ? "white" : brand,
                  }
            }
          >
            <span>{t.total}</span>
            <span className="tabular-nums">{money(invoice.total)}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      {invoice.notes && (
        <div className="px-10 pt-8">
          <div className="text-xs font-bold uppercase tracking-widest text-slate-500">
            {t.notes}
          </div>
          <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
            {invoice.notes}
          </p>
        </div>
      )}

      {/* Footer */}
      <div className="mt-10 px-10 pb-10">
        <div
          className="border-t pt-6"
          style={{ borderColor: isBold ? brand : "#e2e8f0" }}
        >
          {profile.paymentInstructions && (
            <>
              <div
                className="text-xs font-bold uppercase tracking-widest"
                style={{ color: isClassic ? "#334155" : brand }}
              >
                {t.paymentInstructions}
              </div>
              <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {profile.paymentInstructions}
              </p>
            </>
          )}
          <p className="mt-5 text-center text-sm italic text-slate-400">
            {t.thankYou}
          </p>
        </div>
      </div>
    </div>
  );
}
