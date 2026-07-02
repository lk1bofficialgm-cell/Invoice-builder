import { cookies } from "next/headers";
import {
  DEFAULT_LOCALE,
  LOCALE_COOKIE,
  getDict,
  isLocale,
  type Dict,
  type Locale,
} from "./index";

export function getLocale(): Locale {
  const cookie = cookies().get(LOCALE_COOKIE)?.value;
  return isLocale(cookie) ? cookie : DEFAULT_LOCALE;
}

export function getServerDict(): { locale: Locale; dict: Dict } {
  const locale = getLocale();
  return { locale, dict: getDict(locale) };
}
