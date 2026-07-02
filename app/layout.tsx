import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { getLocale } from "@/lib/i18n/server";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "FlyInVoice",
  description: "Fast, professional invoices for your business",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = getLocale();
  return (
    <html lang={locale === "pt-BR" ? "pt-BR" : "en"}>
      <body className={`${inter.variable} font-sans`}>{children}</body>
    </html>
  );
}
