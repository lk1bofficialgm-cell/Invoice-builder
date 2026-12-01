import type { Metadata } from "next";
import { Big_Shoulders_Display, Instrument_Sans, Martian_Mono } from "next/font/google";
import "./globals.css";

// Display: tall condensed headings. Body: plain reading text. Mono: numbers and small labels.
// All three are variable fonts, so every weight comes in one file each.
const display = Big_Shoulders_Display({ subsets: ["latin"], variable: "--font-display", display: "swap" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--font-body", display: "swap" });
const mono = Martian_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Brain",
  description: "Your personal AI agent training camp",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${display.variable} ${body.variable} ${mono.variable} font-sans`}>{children}</body>
    </html>
  );
}
