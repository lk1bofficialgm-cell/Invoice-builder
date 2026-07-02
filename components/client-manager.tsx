"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "./i18n-provider";
import { deleteClient, saveClient } from "@/lib/actions/clients";

export interface ClientRow {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  notes: string | null;
  invoiceCount: number;
}

const EMPTY_FORM = {
  name: "",
  company: "",
  email: "",
  phone: "",
  address: "",
  notes: "",
};

export function ClientManager({ clients }: { clients: ClientRow[] }) {
  const { dict } = useI18n();
  const t = dict.clients;
  const router = useRouter();

  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.name, c.company, c.email, c.phone]
        .filter(Boolean)
        .some((v) => v!.toLowerCase().includes(q))
    );
  }, [clients, search]);

  function startAdd() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  }

  function startEdit(client: ClientRow) {
    setEditingId(client.id);
    setForm({
      name: client.name,
      company: client.company ?? "",
      email: client.email ?? "",
      phone: client.phone ?? "",
      address: client.address ?? "",
      notes: client.notes ?? "",
    });
    setShowForm(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const result = await saveClient({
      id: editingId ?? undefined,
      ...form,
    });
    setSaving(false);
    if (result.ok) {
      setShowForm(false);
      router.refresh();
    }
  }

  async function handleDelete(id: string) {
    if (!confirm(t.confirmDelete)) return;
    setDeleteError(null);
    const result = await deleteClient(id);
    if (!result.ok) {
      setDeleteError(t.deleteBlocked);
    } else {
      router.refresh();
    }
  }

  const field = (key: keyof typeof EMPTY_FORM, label: string) => (
    <div>
      <label className="label">{label}</label>
      <input
        className="input"
        value={form[key]}
        required={key === "name"}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="input max-w-xs"
          placeholder={t.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button type="button" className="btn-primary ml-auto" onClick={startAdd}>
          + {t.add}
        </button>
      </div>

      {deleteError && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {deleteError}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="card space-y-4 p-5">
          <h2 className="font-semibold">{editingId ? t.edit : t.add}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {field("name", t.name)}
            {field("company", t.company)}
            {field("email", t.email)}
            {field("phone", t.phone)}
          </div>
          <div>
            <label className="label">{t.address}</label>
            <textarea
              className="input"
              rows={2}
              value={form.address}
              onChange={(e) =>
                setForm((f) => ({ ...f, address: e.target.value }))
              }
            />
          </div>
          <div>
            <label className="label">{t.notes}</label>
            <textarea
              className="input"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </div>
          <div className="flex gap-3">
            <button type="submit" className="btn-primary" disabled={saving}>
              {t.save}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setShowForm(false)}
            >
              {t.cancel}
            </button>
          </div>
        </form>
      )}

      <div className="card overflow-x-auto">
        {clients.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            {t.empty}
          </p>
        ) : filtered.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">
            {t.noResults}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="px-5 py-3">{t.name}</th>
                <th className="px-5 py-3">{t.company}</th>
                <th className="px-5 py-3">{t.email}</th>
                <th className="px-5 py-3">{t.phone}</th>
                <th className="px-5 py-3 text-right">{dict.common.actions}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((client) => (
                <tr
                  key={client.id}
                  className="border-b border-slate-100 last:border-0 hover:bg-slate-50"
                >
                  <td className="px-5 py-3 font-semibold">
                    {client.name}
                    <span className="ml-2 text-xs font-normal text-slate-400">
                      {client.invoiceCount > 0 &&
                        `${client.invoiceCount} ${t.invoiceCount}`}
                    </span>
                  </td>
                  <td className="px-5 py-3">{client.company}</td>
                  <td className="px-5 py-3 text-slate-500">{client.email}</td>
                  <td className="px-5 py-3 text-slate-500">{client.phone}</td>
                  <td className="px-5 py-3 text-right">
                    <button
                      type="button"
                      className="mr-3 text-sm font-medium text-indigo-600 hover:underline"
                      onClick={() => startEdit(client)}
                    >
                      {t.edit}
                    </button>
                    <button
                      type="button"
                      className="text-sm font-medium text-red-500 hover:underline"
                      onClick={() => handleDelete(client.id)}
                    >
                      {t.delete}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
