"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useI18n } from "./i18n-provider";
import { STATUSES } from "@/lib/totals";
import { deleteInvoice, setInvoiceStatus } from "@/lib/actions/invoices";

export function InvoiceActions({
  id,
  shareSlug,
  status,
}: {
  id: string;
  shareSlug: string;
  status: string;
}) {
  const { dict } = useI18n();
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copyLink() {
    const url = `${window.location.origin}/i/${shareSlug}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function changeStatus(next: string) {
    setBusy(true);
    await setInvoiceStatus(id, next);
    setBusy(false);
    router.refresh();
  }

  async function handleDelete() {
    if (!confirm(dict.detail.confirmDelete)) return;
    setBusy(true);
    await deleteInvoice(id);
    router.push("/invoices");
    router.refresh();
  }

  return (
    <div className="card no-print flex flex-wrap items-center gap-3 p-4">
      <a href={`/api/pdf/${shareSlug}`} download className="btn-primary">
        ⬇ {dict.detail.downloadPdf}
      </a>
      <button type="button" onClick={copyLink} className="btn-secondary">
        {copied ? `✓ ${dict.detail.copied}` : `🔗 ${dict.detail.copyLink}`}
      </button>
      <Link href={`/invoices/${id}/edit`} className="btn-secondary">
        ✏️ {dict.detail.edit}
      </Link>

      <div className="ml-auto flex items-center gap-3">
        <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          {dict.detail.statusLabel}
        </label>
        <select
          className="input w-36"
          value={status}
          disabled={busy}
          onChange={(e) => changeStatus(e.target.value)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {dict.status[s]}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={handleDelete}
          disabled={busy}
          className="btn-danger"
        >
          {dict.detail.delete}
        </button>
      </div>
    </div>
  );
}
