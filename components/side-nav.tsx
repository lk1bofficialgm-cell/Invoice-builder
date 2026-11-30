"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavAgent = { id: string; name: string; emoji: string; color: string; verb: string; busy: boolean; level: number; health: "ok" | "warn" | "bad" };
type Props = {
  appName: string;
  builderId: string;
  pending: number;
  agents: NavAgent[];
  issues: number;
  bad: boolean;
};

const LINKS = (builderId: string) => [
  { href: "/", label: "Command Base", icon: "◈" },
  { href: "/reviews", label: "Review Bay", icon: "⬡", badge: true },
  { href: "/learning", label: "Learning levels", icon: "⬢", health: true },
  { href: "/projects", label: "Projects", icon: "▤" },
  { href: "/skills", label: "Skills", icon: "✧" },
  { href: "/brain", label: "Shared brain", icon: "◎" },
  { href: `/agents/${builderId}/chat`, label: "Builder chat", icon: "⌘" },
  { href: "/connections", label: "Connections", icon: "⇄" },
  { href: "/settings", label: "Settings", icon: "⚙" },
];

export function SideNav({ appName, builderId, pending, agents, issues, bad }: Props) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/chat$/, "")));
  const working = agents.filter((a) => a.busy).length;

  return (
    <div className="flex h-full flex-col gap-5">
      <Link href="/" className="group flex items-center gap-3 px-2">
        <span className="grid h-9 w-9 place-items-center text-lg text-white"
          style={{ background: "linear-gradient(135deg, var(--accent), #ff3fb4)", clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)", boxShadow: "0 0 20px var(--accent)" }}>
          ◈
        </span>
        <span className="min-w-0">
          <span className="block truncate font-display text-lg font-bold uppercase tracking-[0.12em] text-white">{appName}</span>
          <span className="eyebrow block text-[9px]">Agent station</span>
        </span>
      </Link>

      <nav className="flex flex-col gap-0.5 text-sm">
        {LINKS(builderId).map((l) => {
          const on = active(l.href);
          return (
            <Link key={l.href} href={l.href}
              className={`relative flex items-center gap-3 px-3 py-2 transition ${on ? "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-white" : "text-zinc-300 hover:bg-zinc-800/60 hover:text-white"}`}>
              {on && <span className="absolute inset-y-1 left-0 w-0.5" style={{ background: "var(--accent)", boxShadow: "0 0 10px var(--accent)" }} />}
              <span className={`w-4 text-center ${on ? "accent-text" : "text-zinc-500"}`}>{l.icon}</span>
              <span className="flex-1">{l.label}</span>
              {"health" in l && (
                <span className="font-mono text-[10px] font-bold tracking-widest" title={issues ? `${issues} learning issue(s)` : "All agents learning"}
                  style={{ color: bad ? "#ff4d6d" : issues ? "#ffb020" : "#4ade80" }}>
                  {issues ? `● ${issues}` : "● OK"}
                </span>
              )}
              {"badge" in l && l.badge && pending > 0 && (
                <span className="px-1.5 font-mono text-[11px] font-bold text-black" style={{ background: "var(--amber)", clipPath: "polygon(4px 0,100% 0,100% calc(100% - 4px),calc(100% - 4px) 100%,0 100%,0 4px)" }}>{pending}</span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="eyebrow mb-2 flex items-center justify-between px-3">
          <span>Crew</span>
          <span className="text-cyan-300">{working}/{agents.length} active</span>
        </div>
        <div className="-mr-2 flex flex-col gap-0.5 overflow-y-auto pr-2 text-sm">
          {agents.map((a) => {
            const on = path.startsWith(`/agents/${a.id}`);
            return (
              <Link key={a.id} href={`/agents/${a.id}/chat`} title={a.verb}
                className={`flex items-center gap-2.5 px-3 py-1.5 ${on ? "bg-zinc-800/70 text-white" : "text-zinc-300 hover:bg-zinc-800/50 hover:text-white"}`}>
                <span className="status-dot shrink-0" style={{ color: a.busy ? a.color : "#4b4775" }} />
                <span className="truncate">{a.emoji} {a.name}</span>
                <span className="shrink-0 font-mono text-[10px] font-bold" title={`Level ${a.level}`}
                  style={{ color: a.health === "bad" ? "#ff4d6d" : a.health === "warn" ? "#ffb020" : "#c9b8ff" }}>LV{a.level}</span>
                <span className="ml-auto truncate font-mono text-[10px] text-zinc-500">{a.busy ? a.verb.split(" ")[0] : "idle"}</span>
              </Link>
            );
          })}
          <Link href="/agents/new" className="mt-1 flex items-center gap-2.5 px-3 py-1.5 font-display text-xs uppercase tracking-[0.12em] text-cyan-300 hover:text-white">
            <span className="w-2 text-center">+</span> New agent
          </Link>
        </div>
      </div>

      <div className="card px-3 py-2.5 font-mono text-[11px] text-zinc-400">
        <div className="flex justify-between"><span>Reviews waiting</span><span className={pending ? "text-amber-300" : "text-zinc-500"}>{pending}</span></div>
        <div className="flex justify-between"><span>Agents working</span><span className="text-cyan-300">{working}</span></div>
        <Link href="/learning" className="flex justify-between hover:text-white"><span>Learning</span>
          <span style={{ color: bad ? "#ff4d6d" : issues ? "#ffb020" : "#4ade80" }}>{bad ? "PROBLEM" : issues ? "CHECK" : "OK"}</span></Link>
      </div>
    </div>
  );
}
