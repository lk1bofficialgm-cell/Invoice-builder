import { en, type Dict } from "./en";
import { ptBR } from "./pt-br";

export type Locale = "en" | "pt-BR";

export const LOCALES: Locale[] = ["en", "pt-BR"];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "flyinvoice-locale";

const dicts: Record<Locale, Dict> = { en, "pt-BR": ptBR };

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "pt-BR";
}

export function getDict(locale: Locale): Dict {
  return dicts[locale] ?? en;
}

export type { Dict };
