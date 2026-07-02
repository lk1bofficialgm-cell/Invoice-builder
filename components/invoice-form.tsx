"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "./i18n-provider";
import { formatMoney, round2, toDateInputValue } from "@/lib/format";
import { TEMPLATES, computeTotals } from "@/lib/totals";
import { saveClient } from "@/lib/actions/clients";
import {
  createInvoice,
  updateInvoice,
  type InvoicePayload,
} from "@/lib/actions/invoices";

export interface ClientOption {
  id: string;
  name: string;
  company: string | null;
}

interface ItemRow {
  key: number;
  description: string;
  quantity: string;
  unitPrice: string;
}

export interface InvoiceFormInitial {
  id: string;
  clientId: string;
  issueDate: string;
  dueDate: string;
  taxRate: number;
  discountType: string;
  discountValue: number;
  notes: string;
  template: string;
  items: { description: string; quantity: number; unitPrice: number }[];
}

let nextKey = 1;
function newRow(): ItemRow {
  return { key: nextKey++, description: "", quantity: "1", unitPrice: "" };
}

export function InvoiceForm({
  clients: initialClients,
  currency,
  defaultTemplate,
  initial,
}: {
  clients: ClientOption[];
  currency: string;
  defaultTemplate: string;
  initial?: InvoiceFormInitial;
}) {
  const { dict, locale } = useI18n();
  const t = dict.builder;
  const router = useRouter();

  const today = toDateInputValue(new Date());
  const [clients, setClients] = useState(initialClients);
  const [clientId, setClientId] = useState(initial?.clientId ?? "");
  const [issueDate, setIssueDate] = useState(initial?.issueDate ?? today);
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? today);
  const [items, setItems] = useState<ItemRow[]>(() =>
    initial && initial.items.length > 0
      ? initial.items.map((it) => ({
          key: nextKey++,
          description: it.description,
          quantity: String(it.quantity),
          unitPrice: String(it.unitPrice),
        }))
      : [newRow()]
  );
  const [taxRate, setTaxRate] = useState(
    initial ? String(initial.taxRate || "") : ""
  );
  const [discountType, setDiscountType] = useState<"flat" | "percent">(
    initial?.discountType === "percent" ? "percent" : "flat"
  );
  const [discountValue, setDiscountValue] = useState(
    initial ? String(initial.discountValue || "") : ""
  );
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [template, setTemplate] = useState(
    initial?.template ?? defaultTemplate
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Quick-add client
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickName, setQuickName] = useState("");
  const [quickEmail, setQuickEmail] = useState("");
  const [quickPhone, setQuickPhone] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);

  const totals = useMemo(
    () =>
      computeTotals(
        items.map((it) => ({
          description: it.description,
          quantity: parseFloat(it.quantity) || 0,
          unitPrice: parseFloat(it.unitPrice) || 0,
        })),
        parseFloat(taxRate) || 0,
        discountType,
        parseFloat(discountValue) || 0
      ),
    [items, taxRate, discountType, discountValue]
  );

  const money = (n: number) => formatMoney(n, currency, locale);

  function setDuePreset(days: number) {
    const base = new Date(`${issueDate}T00:00:00Z`);
    base.setUTCDate(base.getUTCDate() + days);
    setDueDate(toDateInputValue(base));
  }

  function updateItem(key: number, patch: Partial<ItemRow>) {
    setItems((rows) =>
      rows.map((r) => (r.key === key ? { ...r, ...patch } : r))
    );
  }

  async function handleQuickAdd() {
    if (!quickName.trim()) return;
    setQuickSaving(true);
    const result = await saveClient({
      name: quickName,
      email: quickEmail,
      phone: quickPhone,
    });
    setQuickSaving(false);
    if (result.ok) {
      setClients((cs) =>
        [...cs, { id: result.client.id, name: result.client.name, company: result.client.company }].sort((a, b) =>
          a.name.localeCompare(b.name)
        )
      );
      setClientId(result.client.id);
      setShowQuickAdd(false);
      setQuickName("");
      setQuickEmail("");
      setQuickPhone("");
    }
  }

  async function handleSave(status: "draft" | "sent") {
    setSaving(true);
    setError(null);

    const payload: InvoicePayload = {
      clientId,
      issueDate,
      dueDate,
      taxRate: parseFloat(taxRate) || 0,
      discountType,
      discountValue: parseFloat(discountValue) || 0,
      notes,
      template,
      status,
      items: items.map((it) => ({
        description: it.description,
        quantity: parseFloat(it.quantity) || 0,
        unitPrice: parseFloat(it.unitPrice) || 0,
      })),
    };

    const result = initial
      ? await updateInvoice(initial.id, payload)
      : await createInvoice(payload);

    if (result.ok) {
      router.push(`/invoices/${result.id}`);
      router.refresh();
    } else {
      setError(
        result.error === "validationClient"
          ? t.validationClient
          : t.validationItems
      );
      setSaving(false);
    }
  }

  const inputCell =
    "w-full border-0 bg-transparent px-3 py-2.5 text-sm outline-none focus:bg-indigo-50/40";

  return (
    <div className="space-y-6">
      {/* Client + dates */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="label">{t.clientSection}</h2>
          <select
            className="input"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
          >
            <option value="">{t.selectClient}</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.company ? ` — ${c.company}` : ""}
              </option>
            ))}
          </select>
          {!showQuickAdd ? (
            <button
              type="button"
              onClick={() => setShowQuickAdd(true)}
              className="mt-3 text-sm font-medium text-indigo-600 hover:underline"
            >
              {t.quickAdd}
            </button>
          ) : (
            <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold text-slate-600">
                {t.quickAddTitle}
              </p>
              <input
                className="input"
                placeholder={dict.clients.name}
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  className="input"
                  placeholder={dict.clients.email}
                  value={quickEmail}
                  onChange={(e) => setQuickEmail(e.target.value)}
                />
                <input
                  className="input"
                  placeholder={dict.clients.phone}
                  value={quickPhone}
                  onChange={(e) => setQuickPhone(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleQuickAdd}
                  disabled={quickSaving || !quickName.trim()}
                >
                  {t.quickAddSave}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setShowQuickAdd(false)}
                >
                  {dict.clients.cancel}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="card p-5">
          <h2 className="label">{t.datesSection}</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">{t.issueDate}</label>
              <input
                type="date"
                className="input"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
              />
            </div>
            <div>
              <label className="label">{t.dueDate}</label>
              <input
                type="date"
                className="input"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {[
              { label: t.dueOnReceipt, days: 0 },
              { label: t.net15, days: 15 },
              { label: t.net30, days: 30 },
            ].map((preset) => (
              <button
                key={preset.days}
                type="button"
                onClick={() => setDuePreset(preset.days)}
                className="rounded-full border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 transition hover:border-indigo-400 hover:text-indigo-600"
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="mt-4">
            <label className="label">{t.template}</label>
            <select
              className="input"
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
            >
              {TEMPLATES.map((tpl) => (
                <option key={tpl} value={tpl}>
                  {dict.templates[tpl]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Line items */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3">
          <h2 className="label mb-0">{t.itemsSection}</h2>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th className="px-3 py-2">{t.description}</th>
              <th className="w-24 px-3 py-2 text-right">{t.quantity}</th>
              <th className="w-36 px-3 py-2 text-right">{t.unitPrice}</th>
              <th className="w-32 px-3 py-2 text-right">{t.amount}</th>
              <th className="w-12" />
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const amount = round2(
                (parseFloat(row.quantity) || 0) *
                  (parseFloat(row.unitPrice) || 0)
              );
              return (
                <tr key={row.key} className="border-b border-slate-100">
                  <td>
                    <input
                      className={inputCell}
                      placeholder={t.descriptionPlaceholder}
                      value={row.description}
                      onChange={(e) =>
                        updateItem(row.key, { description: e.target.value })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className={`${inputCell} text-right`}
                      value={row.quantity}
                      onChange={(e) =>
                        updateItem(row.key, { quantity: e.target.value })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      className={`${inputCell} text-right`}
                      value={row.unitPrice}
                      onChange={(e) =>
                        updateItem(row.key, { unitPrice: e.target.value })
                      }
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums">
                    {money(amount)}
                  </td>
                  <td className="px-2 text-center">
                    <button
                      type="button"
                      title={t.removeItem}
                      onClick={() =>
                        setItems((rows) =>
                          rows.length > 1
                            ? rows.filter((r) => r.key !== row.key)
                            : [newRow()]
                        )
                      }
                      className="text-slate-400 transition hover:text-red-500"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="px-5 py-3">
          <button
            type="button"
            onClick={() => setItems((rows) => [...rows, newRow()])}
            className="text-sm font-medium text-indigo-600 hover:underline"
          >
            {t.addItem}
          </button>
        </div>
      </div>

      {/* Notes + totals */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="label">{t.notesSection}</h2>
          <textarea
            className="input min-h-32"
            placeholder={t.notesPlaceholder}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <div className="card p-5">
          <h2 className="label">{t.totalsSection}</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">{t.subtotal}</span>
              <span className="font-semibold tabular-nums">
                {money(totals.subtotal)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">{t.taxRate}</span>
              <input
                type="number"
                min="0"
                step="0.01"
                placeholder="0"
                className="input w-28 text-right"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">{t.discount}</span>
              <div className="flex items-center gap-2">
                <div className="flex overflow-hidden rounded-lg border border-slate-300">
                  {(["flat", "percent"] as const).map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setDiscountType(type)}
                      className={`px-3 py-1.5 text-xs font-semibold transition ${
                        discountType === type
                          ? "bg-indigo-600 text-white"
                          : "bg-white text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {type === "flat" ? t.discountFlat : t.discountPercent}
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0"
                  className="input w-28 text-right"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                />
              </div>
            </div>
            {totals.discount > 0 && (
              <div className="flex items-center justify-between text-slate-500">
                <span>{t.discount}</span>
                <span className="tabular-nums">−{money(totals.discount)}</span>
              </div>
            )}
            {totals.taxAmount > 0 && (
              <div className="flex items-center justify-between text-slate-500">
                <span>{t.tax}</span>
                <span className="tabular-nums">{money(totals.taxAmount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base font-bold">
              <span>{t.total}</span>
              <span className="tabular-nums">{money(totals.total)}</span>
            </div>
          </div>
        </div>
      </div>

      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          className="btn-secondary"
          disabled={saving}
          onClick={() => handleSave("draft")}
        >
          {saving ? t.saving : t.saveDraft}
        </button>
        <button
          type="button"
          className="btn-primary"
          disabled={saving}
          onClick={() => handleSave("sent")}
        >
          {saving ? t.saving : t.saveSent}
        </button>
      </div>
    </div>
  );
}
