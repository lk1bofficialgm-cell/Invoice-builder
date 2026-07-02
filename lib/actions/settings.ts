"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { put } from "@vercel/blob";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/require-auth";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";
import { TEMPLATES } from "@/lib/invoice";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

async function storeLogo(file: File): Promise<string> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`logos/${Date.now()}-${file.name}`, file, {
      access: "public",
    });
    return blob.url;
  }
  // No Blob token: inline the logo as a data URL (fine for small images).
  const buffer = Buffer.from(await file.arrayBuffer());
  return `data:${file.type};base64,${buffer.toString("base64")}`;
}

export async function saveSettings(formData: FormData) {
  await requireAuth();

  const language = String(formData.get("language") ?? "en");
  const template = String(formData.get("defaultTemplate") ?? "modern");

  const data: Record<string, string | null> = {
    businessName: String(formData.get("businessName") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim() || null,
    phone: String(formData.get("phone") ?? "").trim() || null,
    email: String(formData.get("email") ?? "").trim() || null,
    website: String(formData.get("website") ?? "").trim() || null,
    paymentInstructions:
      String(formData.get("paymentInstructions") ?? "").trim() || null,
    brandColor: String(formData.get("brandColor") ?? "#4f46e5"),
    defaultTemplate: (TEMPLATES as readonly string[]).includes(template)
      ? template
      : "modern",
    language: isLocale(language) ? language : "en",
    currency: String(formData.get("currency") ?? "USD"),
  };

  const logo = formData.get("logo");
  if (logo instanceof File && logo.size > 0) {
    if (logo.size > MAX_LOGO_BYTES) {
      return { ok: false as const, error: "logoTooLarge" as const };
    }
    data.logoUrl = await storeLogo(logo);
  } else if (formData.get("removeLogo") === "1") {
    data.logoUrl = null;
  }

  const existing = await prisma.businessProfile.findFirst();
  if (existing) {
    await prisma.businessProfile.update({ where: { id: existing.id }, data });
  } else {
    await prisma.businessProfile.create({ data: data as any });
  }

  cookies().set(LOCALE_COOKIE, data.language as string, {
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  });

  revalidatePath("/", "layout");
  return { ok: true as const };
}
