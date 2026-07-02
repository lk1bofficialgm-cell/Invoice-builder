import { I18nProvider } from "@/components/i18n-provider";
import { Nav } from "@/components/nav";
import { getServerDict } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { locale, dict } = getServerDict();

  return (
    <I18nProvider locale={locale} dict={dict}>
      <Nav />
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </I18nProvider>
  );
}
