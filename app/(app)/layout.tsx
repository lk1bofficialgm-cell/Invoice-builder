import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { getBuilder } from "@/lib/brain/builder";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [settings, builder, agents, pending] = await Promise.all([
    getSettings(),
    getBuilder(),
    prisma.agent.findMany({ where: { isBuilder: false }, orderBy: { createdAt: "asc" } }),
    prisma.review.count({ where: { status: "pending" } }),
  ]);

  const nav = (
    <nav className="flex flex-col gap-1 text-sm">
      <Link href="/" className="rounded-lg px-3 py-2 hover:bg-zinc-800">🛰️ Command Base</Link>
      <Link href="/reviews" className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-zinc-800">
        <span>🛎️ Review Bay</span>
        {pending > 0 && <span className="rounded-full bg-orange-500 px-2 text-xs font-bold text-black">{pending}</span>}
      </Link>
      <Link href="/projects" className="rounded-lg px-3 py-2 hover:bg-zinc-800">📁 Projects</Link>
      <Link href="/skills" className="rounded-lg px-3 py-2 hover:bg-zinc-800">🧩 Skills</Link>
      <Link href="/brain" className="rounded-lg px-3 py-2 hover:bg-zinc-800">🧠 Shared brain</Link>
      <Link href={`/agents/${builder.id}/chat`} className="rounded-lg px-3 py-2 hover:bg-zinc-800">🛠️ Builder chat</Link>
      <Link href="/connections" className="rounded-lg px-3 py-2 hover:bg-zinc-800">🔌 Connections</Link>
      <Link href="/settings" className="rounded-lg px-3 py-2 hover:bg-zinc-800">⚙️ Settings & Claude Code</Link>
      <div className="mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">Agents</div>
      {agents.map((a) => (
        <Link key={a.id} href={`/agents/${a.id}/chat`} className="truncate rounded-lg px-3 py-2 hover:bg-zinc-800">
          {a.emoji} {a.name}
        </Link>
      ))}
      <Link href="/agents/new" className="rounded-lg px-3 py-2 accent-text hover:bg-zinc-800">+ New agent</Link>
    </nav>
  );

  return (
    <div style={{ ["--accent" as string]: settings.accentColor }} className="min-h-screen md:flex">
      <aside className="hidden w-60 shrink-0 border-r border-zinc-800 p-4 md:block">
        <Link href="/" className="mb-6 block px-3 text-lg font-bold">
          <span className="accent-text">●</span> {settings.appName}
        </Link>
        {nav}
      </aside>
      <details className="border-b border-zinc-800 p-4 md:hidden">
        <summary className="cursor-pointer font-bold">
          <span className="accent-text">●</span> {settings.appName}
        </summary>
        <div className="mt-3">{nav}</div>
      </details>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
