"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "./i18n-provider";
import { TEMPLATES } from "@/lib/totals";
import { saveSettings } from "@/lib/actions/settings";
import type { ProfileData } from "@/lib/profile";

const CURRENCIES = ["USD", "BRL", "EUR", "GBP", "CAD", "AUD"];

export function SettingsForm({ profile }: { profile: ProfileData }) {
  const { dict } = useI18n();
  const t = dict.settings;
  const router = useRouter();

  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(
    profile.logoUrl
  );
  const [removeLogo, setRemoveLogo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleLogoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setMessage(t.logoTooLarge);
      e.target.value = "";
      return;
    }
    setMessage(null);
    setRemoveLogo(false);
    setLogoPreview(URL.createObjectURL(file));
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    const formData = new FormData(e.currentTarget);
    if (removeLogo) formData.set("removeLogo", "1");

    const result = await saveSettings(formData);
    setSaving(false);
    if (result.ok) {
      setMessage(t.saved);
      router.refresh();
    } else {
      setMessage(t.logoTooLarge);
    }
  }

  const input = (
    name: keyof ProfileData,
    label: string,
    type = "text"
  ) => (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type={type}
        defaultValue={(profile[name] as string | null) ?? ""}
        className="input"
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      {/* Business profile */}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">{t.businessSection}</h2>
        {input("businessName", t.businessName)}
        <div>
          <label className="label">{t.logo}</label>
          <div className="flex items-center gap-4">
            {logoPreview && !removeLogo && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoPreview}
                alt="Logo"
                className="h-14 w-auto rounded border border-slate-200 object-contain p-1"
              />
            )}
            <input
              ref={fileRef}
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/svg+xml,image/webp"
              onChange={handleLogoChange}
              className="text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            />
            {logoPreview && !removeLogo && (
              <button
                type="button"
                className="text-sm font-medium text-red-500 hover:underline"
                onClick={() => {
                  setRemoveLogo(true);
                  setLogoPreview(null);
                  if (fileRef.current) fileRef.current.value = "";
                }}
              >
                {t.removeLogo}
              </button>
            )}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="address">
            {t.address}
          </label>
          <textarea
            id="address"
            name="address"
            rows={2}
            defaultValue={profile.address ?? ""}
            className="input"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {input("phone", t.phone)}
          {input("email", t.email, "email")}
        </div>
        {input("website", t.website)}
      </section>

      {/* Payment instructions */}
      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">{t.paymentSection}</h2>
        <p className="text-sm text-slate-500">{t.paymentHint}</p>
        <textarea
          name="paymentInstructions"
          rows={4}
          defaultValue={profile.paymentInstructions ?? ""}
          className="input"
        />
      </section>

      {/* Branding */}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">{t.brandSection}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="brandColor">
              {t.brandColor}
            </label>
            <input
              id="brandColor"
              name="brandColor"
              type="color"
              defaultValue={profile.brandColor}
              className="h-10 w-20 cursor-pointer rounded border border-slate-300"
            />
          </div>
          <div>
            <label className="label" htmlFor="defaultTemplate">
              {t.defaultTemplate}
            </label>
            <select
              id="defaultTemplate"
              name="defaultTemplate"
              defaultValue={profile.defaultTemplate}
              className="input"
            >
              {TEMPLATES.map((tpl) => (
                <option key={tpl} value={tpl}>
                  {dict.templates[tpl]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Language & region */}
      <section className="card space-y-4 p-5">
        <h2 className="font-semibold">{t.languageSection}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="language">
              {t.language}
            </label>
            <select
              id="language"
              name="language"
              defaultValue={profile.language}
              className="input"
            >
              <option value="en">{t.langEnglish}</option>
              <option value="pt-BR">{t.langPortuguese}</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="currency">
              {t.currency}
            </label>
            <select
              id="currency"
              name="currency"
              defaultValue={profile.currency}
              className="input"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {message && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </p>
      )}

      <button type="submit" className="btn-primary" disabled={saving}>
        {saving ? t.saving : t.save}
      </button>
    </form>
  );
}
