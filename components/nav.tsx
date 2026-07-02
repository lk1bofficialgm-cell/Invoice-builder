"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useI18n } from "./i18n-provider";

export function Nav() {
  const pathname = usePathname();
  const { dict } = useI18n();

  const links = [
    { href: "/", label: dict.nav.dashboard },
    { href: "/invoices", label: dict.nav.invoices },
    { href: "/clients", label: dict.nav.clients },
    { href: "/settings", label: dict.nav.settings },
  ];

  function isActive(href: string) {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  }

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="text-lg font-bold tracking-tight">
            Fly<span className="text-indigo-600">In</span>Voice
          </Link>
          <nav className="flex items-center gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  isActive(link.href)
                    ? "bg-indigo-50 text-indigo-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
        <button
          onClick={() => signOut({ callbackUrl: "/login" })}
          className="text-sm font-medium text-slate-500 transition hover:text-slate-900"
        >
          {dict.nav.logout}
        </button>
      </div>
    </header>
  );
}
