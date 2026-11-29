import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { getBuilder } from "@/lib/brain/builder";
import { modelLabel } from "@/lib/models";

export default async function Home() {
  const [settings, builder, agents, memoryCount, connectionCount, chatCount] = await Promise.all([
    getSettings(),
    getBuilder(),
    prisma.agent.findMany({
      where: { isBuilder: false },
      include: { _count: { select: { memories: true, chats: true } }, teammates: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.memory.count(),
    prisma.connection.count(),
    prisma.conversation.count(),
  ]);

  const stats = [
    ["Agents", agents.length],
    ["Memories", memoryCount],
    ["Connections", connectionCount],
    ["Chats", chatCount],
  ] as const;

  return (
    <div className="mx-auto max-w-5xl space-y-8 p-4 md:p-8">
      <header>
        <h1 className="text-3xl font-bold">{settings.appName}</h1>
        <p className="text-zinc-400">{settings.tagline}</p>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map(([label, n]) => (
          <div key={label} className="card p-4">
            <div className="text-2xl font-bold">{n}</div>
            <div className="text-xs uppercase tracking-wide text-zinc-500">{label}</div>
          </div>
        ))}
      </div>

      <Link href={`/agents/${builder.id}/chat`} className="card block p-5 transition hover:border-[var(--accent)]">
        <div className="text-lg font-semibold">🛠️ Builder chat</div>
        <p className="text-sm text-zinc-400">
          Tell it what you want — “make a research agent”, “make Max and Ava teammates”, “change the color to green”,
          or “add a notes page” — and it changes the app for you.
        </p>
      </Link>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Your agents</h2>
          <Link href="/agents/new" className="btn-primary">+ New agent</Link>
        </div>
        {agents.length === 0 ? (
          <div className="card p-8 text-center text-zinc-400">
            No agents yet. Create one, or ask the Builder to make one for you.
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {agents.map((a) => (
              <div key={a.id} className="card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-lg font-semibold">{a.emoji} {a.name}</div>
                    <p className="truncate text-sm text-zinc-400">{a.role || "No role yet"}</p>
                  </div>
                  <span className="pill shrink-0">{modelLabel(a.model)}</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-400">
                  <span className="pill">🧠 {a._count.memories} memories</span>
                  <span className="pill">💬 {a._count.chats} chats</span>
                  {a.teammates.length > 0 && (
                    <span className="pill">🤝 {a.teammates.map((t) => t.name).join(", ")}</span>
                  )}
                </div>
                <div className="mt-4 flex gap-2">
                  <Link href={`/agents/${a.id}/chat`} className="btn-primary">Chat</Link>
                  <Link href={`/agents/${a.id}`} className="btn-secondary">Train</Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
