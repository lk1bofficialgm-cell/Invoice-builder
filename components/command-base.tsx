"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { ROOMS, station, type RoomId } from "@/lib/brain/stations";
import type { World } from "@/lib/brain/world";

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// Line up agents that share a station side by side (rows of 3).
function offset(i: number, n: number) {
  const perRow = 3;
  const row = Math.floor(i / perRow);
  const inRow = Math.min(perRow, n - row * perRow);
  const col = i % perRow;
  return { dx: (col - (inRow - 1) / 2) * 9, dy: row * 9 };
}

// The 3D lab only runs in the browser.
const Lab3D = dynamic(() => import("./lab-3d"), {
  ssr: false,
  loading: () => <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">Powering up the lab…</div>,
});

export function CommandBase({ initial }: { initial: World }) {
  const [world, setWorld] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [, tick] = useState(0);
  const [view, setView] = useState<"3d" | "2d">("3d");

  useEffect(() => {
    try {
      if (localStorage.getItem("brain-view") === "2d") setView("2d");
    } catch {}
  }, []);
  function pickView(v: "3d" | "2d") {
    setView(v);
    try { localStorage.setItem("brain-view", v); } catch {}
  }

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/world", { cache: "no-store" });
        if (res.ok && alive) setWorld(await res.json());
      } catch {}
    };
    const poll = setInterval(load, 3000);
    const clock = setInterval(() => tick((t) => t + 1), 15000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(clock);
    };
  }, []);

  const placed = useMemo(() => {
    const groups: Record<string, string[]> = {};
    for (const a of world.agents) (groups[station(a.status).room] ??= []).push(a.id);
    return world.agents.map((a) => {
      const st = station(a.status);
      const g = groups[st.room];
      const { dx, dy } = offset(g.indexOf(a.id), g.length);
      return { ...a, st, x: st.x + dx, y: st.y + 14 + dy };
    });
  }, [world.agents]);

  const busyRooms = new Set(world.agents.filter((a) => a.status !== "idle").map((a) => station(a.status).room));
  const sel = placed.find((a) => a.id === selected) ?? null;
  const events = sel ? world.events.filter((e) => e.agentId === sel.id) : world.events;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-3">
        {world.pendingReviews > 0 && (
          <Link href="/reviews" className="flex items-center gap-3 border-l-2 border-[var(--amber)] bg-[var(--amber)]/10 px-4 py-2.5 text-sm text-amber-100 transition hover:bg-[var(--amber)]/20" style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)" }}>
            <span className="status-dot" style={{ background: "var(--amber)", boxShadow: "0 0 10px var(--amber)" }} />
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--amber)]">Review queue</span>
            <span>{world.pendingReviews} {world.pendingReviews === 1 ? "thing is" : "things are"} waiting for your OK</span>
            <span className="ml-auto font-mono text-xs">OPEN →</span>
          </Link>
        )}
        <div className="flex items-center justify-between gap-3">
          <div className="eyebrow">Station view</div>
          <div className="inline-flex border border-zinc-800 bg-zinc-950/60 p-0.5 font-mono text-[11px] uppercase tracking-widest">
            {(["3d", "2d"] as const).map((v) => (
              <button key={v} type="button" onClick={() => pickView(v)}
                className={`px-3 py-1 font-semibold ${view === v ? "bg-[var(--accent)] text-white shadow-[0_0_14px_var(--accent)]" : "text-zinc-400 hover:text-zinc-200"}`}>
                {v === "3d" ? "3D station" : "2D map"}
              </button>
            ))}
          </div>
        </div>
        {view === "3d" ? (
          <div className="hud-frame relative aspect-[3/4] w-full overflow-hidden border border-zinc-800 bg-[#03030c] shadow-[0_0_60px_-20px_var(--accent)] sm:aspect-[16/10]">
            <Lab3D agents={world.agents} reviews={world.pendingReviews} ops={world.ops} selected={selected} onSelect={setSelected} onFail={() => pickView("2d")} />
          </div>
        ) : (
        <div className="base-floor base-scan relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-zinc-800 shadow-[0_0_60px_-20px_var(--accent)]">
          {/* stations */}
          {(Object.keys(ROOMS) as RoomId[]).map((key) => {
            const st = ROOMS[key];
            const on = busyRooms.has(key);
            return (
              <div key={key} className="absolute -translate-x-1/2 -translate-y-1/2 text-center" style={{ left: `${st.x}%`, top: `${st.y}%` }}>
                <div
                  className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border text-base backdrop-blur sm:h-14 sm:w-14 sm:text-2xl"
                  style={{
                    borderColor: on ? st.color : "#27272a",
                    background: on ? `${st.color}22` : "#09090bcc",
                    boxShadow: on ? `0 0 24px -4px ${st.color}` : "none",
                  }}
                >
                  {st.icon}
                </div>
                <div className="mt-1 hidden whitespace-nowrap text-[11px] font-semibold sm:block uppercase tracking-widest" style={{ color: on ? st.color : "#71717a" }}>
                  {st.name}
                </div>
              </div>
            );
          })}

          {/* agents */}
          {placed.map((a) => {
            const active = a.status !== "idle";
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => setSelected(selected === a.id ? null : a.id)}
                className="agent-bot z-10 flex flex-col items-center focus:outline-none"
                style={{ left: `${a.x}%`, top: `${a.y}%` }}
                title={`${a.name}: ${a.st.verb}${a.detail ? ` — ${a.detail}` : ""}`}
              >
                <div className="relative">
                  {active && <span className="agent-ring absolute inset-0 rounded-full" style={{ boxShadow: `0 0 0 2px ${a.st.color}` }} />}
                  {active && (
                    <span className="agent-orbit absolute -inset-1 rounded-full border-2 border-transparent" style={{ borderTopColor: a.st.color }} />
                  )}
                  <div
                    className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 bg-zinc-950 text-base sm:h-11 sm:w-11 sm:text-xl"
                    style={{
                      borderColor: selected === a.id ? "#fff" : a.st.color,
                      boxShadow: `0 0 18px -2px ${a.st.color}`,
                    }}
                  >
                    {a.emoji}
                  </div>
                </div>
                <div className="mt-0.5 flex items-center gap-1 rounded bg-zinc-950/80 px-1.5 text-[9px] font-semibold text-zinc-100 sm:text-[11px]">
                  {a.name}
                  {active && (
                    <span className="dot-blink inline-flex gap-px" style={{ color: a.st.color }}>
                      <span>•</span><span>•</span><span>•</span>
                    </span>
                  )}
                </div>
                {active && a.detail && (
                  <div className="mt-0.5 hidden max-w-[10rem] truncate rounded-md border px-2 py-0.5 text-[10px] text-zinc-200 sm:block"
                    style={{ borderColor: `${a.st.color}66`, background: "#09090be6" }}>
                    {a.detail}
                  </div>
                )}
              </button>
            );
          })}

          {placed.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-zinc-400">
              The base is empty. Create an agent to bring it to life.
            </div>
          )}
        </div>
        )}
        <p className="font-mono text-[11px] text-zinc-500"><span className="text-[var(--cyan)]">● LIVE</span> · updates every few seconds · {view === "3d" ? "drag to look around, pinch or scroll to zoom, tap a robot or its screen to follow it" : "tap an agent to follow it"}</p>
      </div>

      {/* side panel */}
      <aside className="card flex max-h-[34rem] flex-col p-4">
        {sel ? (
          <div className="mb-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center justify-between">
              <div className="text-lg font-semibold">{sel.emoji} {sel.name}</div>
              <button onClick={() => setSelected(null)} className="text-xs text-zinc-500 hover:text-zinc-200">all agents</button>
            </div>
            <p className="text-sm text-zinc-400">{sel.role || "No role yet"}</p>
            <p className="mt-2 text-sm" style={{ color: sel.st.color }}>
              {sel.st.icon} {sel.st.verb} · {sel.st.name}
            </p>
            {sel.detail && <p className="text-sm text-zinc-300">{sel.detail}</p>}
            <div className="mt-3 flex gap-2">
              <Link href={`/agents/${sel.id}/chat`} className="btn-primary px-3 py-1.5">Chat</Link>
              <Link href={`/agents/${sel.id}`} className="btn-secondary px-3 py-1.5">Train</Link>
            </div>
          </div>
        ) : (
          <div className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">Live feed</div>
        )}
        <ul className="-mr-2 flex-1 space-y-2 overflow-y-auto pr-2">
          {events.length === 0 && <li className="text-sm text-zinc-500">Nothing yet. Activity shows up here as agents work.</li>}
          {events.map((e) => {
            const st = station(e.status);
            return (
              <li key={e.id} className="text-sm">
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span style={{ color: st.color }}>{st.icon}</span>
                  {!sel && <span className="font-semibold text-zinc-300">{e.emoji} {e.name}</span>}
                  <span>{ago(e.at)}</span>
                </div>
                <p className="break-words text-zinc-200">{e.text}</p>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
