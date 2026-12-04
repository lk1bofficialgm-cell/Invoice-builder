import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { getBuilder } from "@/lib/brain/builder";
import { station, STALE_MS } from "@/lib/brain/stations";
import { SideNav } from "@/components/side-nav";
import { getLearning } from "@/lib/brain/learning";
import { LogoIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [settings, builder, agents, pending, learning, inbox, due] = await Promise.all([
    getSettings(),
    getBuilder(),
    prisma.agent.findMany({ where: { isBuilder: false }, orderBy: { createdAt: "asc" } }),
    prisma.review.count({ where: { status: "pending" } }),
    getLearning().catch(() => null),
    prisma.inboxMessage.count({ where: { status: { in: ["new", "drafted"] } } }),
    prisma.post.count({ where: { status: "scheduled", scheduledAt: { lte: new Date() } } }),
  ]);
  const now = Date.now();
  const crew = agents.map((a) => {
    const stale = a.status !== "waiting" && now - a.statusAt.getTime() > STALE_MS;
    const st = station(stale ? "idle" : a.status);
    const l = learning?.agents.find((x) => x.agentId === a.id);
    return { id: a.id, name: a.name, emoji: a.emoji, color: st.color, verb: st.verb, busy: !stale && a.status !== "idle", level: l?.level ?? a.level, health: l?.health ?? "ok" };
  });
  const issues = learning
    ? learning.agents.filter((x) => x.health !== "ok").length + learning.system.filter((c) => c.state !== "ok").length
    : 0;
  const bad = !!learning && (learning.agents.some((x) => x.health === "bad") || learning.system.some((c) => c.state === "bad"));
  const nav = <SideNav appName={settings.appName} builderId={builder.id} pending={pending} agents={crew} issues={issues} bad={bad} inbox={inbox} due={due} />;

  return (
    <div style={{ ["--accent" as string]: settings.accentColor }} className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-zinc-800/80 bg-zinc-950/60 p-4 backdrop-blur [scrollbar-width:thin] md:block">
        {nav}
      </aside>
      <details className="sticky top-0 z-40 border-b border-zinc-800 bg-zinc-950/90 p-4 backdrop-blur md:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between font-display text-xl font-bold uppercase tracking-widest">
          <span className="flex min-w-0 items-center gap-2.5"><LogoIcon size={30} /><span className="truncate">{settings.appName}</span></span>
          <span className="eyebrow">Menu{pending ? ` · ${pending} waiting` : ""}</span>
        </summary>
        <div className="mt-4 max-h-[70vh] overflow-y-auto">{nav}</div>
      </details>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
