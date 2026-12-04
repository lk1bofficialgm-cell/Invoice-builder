"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import type { RoomId } from "@/lib/brain/stations";
import { AgentIcon, LogoIcon, RoomIcon } from "./icons";

type NavAgent = { id: string; name: string; emoji: string; color: string; verb: string; busy: boolean; level: number; health: "ok" | "warn" | "bad" };
type Props = {
  appName: string;
  builderId: string;
  pending: number;
  agents: NavAgent[];
  issues: number;
  bad: boolean;
  inbox: number;
  due: number;
};

type NavLink = { href: string; label: string; icon: string; room?: RoomId; badge?: "pending" | "inbox" | "due"; health?: boolean };
const SECTIONS = (builderId: string): { title: string; links: NavLink[] }[] => [
  { title: "Station", links: [
    { href: "/", label: "Command Base", icon: "◈" },
    { href: "/reviews", label: "Review Bay", icon: "⬡", room: "review", badge: "pending" },
    { href: "/learning", label: "Learning levels", icon: "⬢", health: true },
    { href: "/council", label: "Council", icon: "⚖" },
    { href: "/autopilot", label: "Autopilot", icon: "▶" },
    { href: "/engine-lab", label: "Engine Lab", icon: "⚙" },
    { href: "/model-bay", label: "Model Bay", icon: "✦" },
    { href: `/agents/${builderId}/chat`, label: "Station Chief", icon: "⌘" },
  ] },
  { title: "Rooms", links: [
    { href: "/factory", label: "Factory", icon: "▣", room: "factory" },
    { href: "/treasury", label: "Treasury", icon: "◇", room: "treasury" },
    { href: "/tokens", label: "Token Vault", icon: "◈", room: "treasury" },
    { href: "/comms", label: "Comms Lab", icon: "✉", room: "comms", badge: "inbox" },
    { href: "/publishing", label: "Publishing Bay", icon: "➚", room: "publishing", badge: "due" },
    { href: "/war-room", label: "War Room", icon: "⚑", room: "war" },
    { href: "/archives", label: "Archives", icon: "▤", room: "archives" },
  ] },
  { title: "Setup", links: [
    { href: "/projects", label: "Projects", icon: "▥" },
    { href: "/skills", label: "Skills", icon: "✧" },
    { href: "/brain", label: "Shared brain", icon: "◎" },
    { href: "/connections", label: "Connections", icon: "⇄" },
    { href: "/settings", label: "Settings", icon: "⚙" },
  ] },
];

export function SideNav({ appName, builderId, pending, agents, issues, bad, inbox, due }: Props) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href.replace(/\/chat$/, "")));
  const working = agents.filter((a) => a.busy).length;

  return (
    <div className="flex h-full flex-col gap-5">
      <Link href="/" className="group flex items-center gap-3 px-2">
        <LogoIcon size={40} className="drop-shadow-[0_0_10px_var(--accent)] transition group-hover:scale-105" />
        <span className="min-w-0">
          <span className="block truncate font-display text-2xl font-bold uppercase leading-none tracking-widest text-white">{appName}</span>
          <span className="eyebrow mt-1 block text-[9px]">Agent station</span>
        </span>
      </Link>

      <nav className="flex flex-col gap-3 text-sm">
        {SECTIONS(builderId).map((sec) => (
          <div key={sec.title} className="flex flex-col gap-0.5">
            <div className="eyebrow mb-1 px-3 text-[9px]">{sec.title}</div>
            {sec.links.map((l) => {
              const on = active(l.href);
              const count = l.badge === "pending" ? pending : l.badge === "inbox" ? inbox : l.badge === "due" ? due : 0;
              return (
                <Link key={l.href} href={l.href}
                  className={`relative flex items-center gap-3 px-3 py-1 transition ${on ? "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-white" : "text-zinc-300 hover:bg-zinc-800/60 hover:text-white"}`}>
                  {on && <span className="absolute inset-y-1 left-0 w-0.5" style={{ background: "var(--accent)", boxShadow: "0 0 10px var(--accent)" }} />}
                  {l.room
                    ? <RoomIcon id={l.room} size={20} className={`-mx-0.5 ${on ? "" : "opacity-80"}`} />
                    : <span className={`w-4 text-center ${on ? "accent-text" : "text-zinc-500"}`}>{l.icon}</span>}
                  <span className="flex-1">{l.label}</span>
                  {l.health && (
                    <span className="font-mono text-[10px] font-bold tracking-widest" title={issues ? `${issues} learning issue(s)` : "All agents learning"}
                      style={{ color: bad ? "#ff4d6d" : issues ? "#ffb020" : "#4ade80" }}>
                      {issues ? `● ${issues}` : "● OK"}
                    </span>
                  )}
                  {count > 0 && (
                    <span className="px-1.5 font-mono text-[11px] font-bold text-black" style={{ background: l.badge === "pending" ? "var(--amber)" : "var(--cyan)", clipPath: "polygon(4px 0,100% 0,100% calc(100% - 4px),calc(100% - 4px) 100%,0 100%,0 4px)" }}>{count}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="flex shrink-0 flex-col">
        <div className="eyebrow mb-2 flex items-center justify-between px-3">
          <span>Crew</span>
          <span className="text-cyan-300">{working}/{agents.length} active</span>
        </div>
        <div className="flex flex-col gap-0.5 text-sm">
          {agents.map((a) => {
            const on = path.startsWith(`/agents/${a.id}`);
            return (
              <Link key={a.id} href={`/agents/${a.id}/chat`} title={a.verb}
                className={`flex items-center gap-2.5 px-3 py-1.5 ${on ? "bg-zinc-800/70 text-white" : "text-zinc-300 hover:bg-zinc-800/50 hover:text-white"}`}>
                <span className="status-dot shrink-0" style={{ color: a.busy ? a.color : "#4b4775" }} />
                <AgentIcon name={a.name} emoji={a.emoji} size={20} />
                <span className="truncate">{a.name}</span>
                <span className="shrink-0 font-mono text-[10px] font-bold" title={`Level ${a.level}`}
                  style={{ color: a.health === "bad" ? "#ff4d6d" : a.health === "warn" ? "#ffb020" : "#c9b8ff" }}>LV{a.level}</span>
                <span className="ml-auto shrink-[99] truncate font-mono text-[10px] text-zinc-500">{a.busy ? a.verb.split(" ")[0] : "idle"}</span>
              </Link>
            );
          })}
          <Link href="/agents/new" className="mt-1 flex items-center gap-2.5 px-3 py-1.5 font-display text-base font-bold uppercase tracking-widest text-cyan-300 hover:text-white">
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

      <button type="button" onClick={() => signOut({ callbackUrl: "/login" })}
        className="mt-auto px-3 py-1 text-left font-mono text-[11px] uppercase tracking-widest text-zinc-500 hover:text-red-300">
        ⏻ Sign out
      </button>
    </div>
  );
}
