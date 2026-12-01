"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ROOMS, station, type RoomId } from "@/lib/brain/stations";
import type { World } from "@/lib/brain/world";
import { AgentIcon, AgentTag, RoomIcon } from "./icons";

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}

// ---- 2D map layout -------------------------------------------------------
// The map picture is 2336 x 1744. Sizes below are in "u" = 1% of the map's
// width, which the CSS reads as container units (cqw), so the whole map scales
// as one piece from a phone to a wide screen.
const MAP_RATIO = 2336 / 1744;
const ROOM_IDS = Object.keys(ROOMS) as RoomId[];
/** Rooms that have their own page. Tapping the room's sign opens it. */
const ROOM_PAGE: Partial<Record<RoomId, string>> = {
  war: "/war-room", archives: "/archives", publishing: "/publishing", factory: "/factory",
  comms: "/comms", review: "/reviews", treasury: "/treasury",
};
/** Badge sizes to try, biggest first: [size in u, smallest size in px]. */
const BADGE_SIZES: [number, number][] = [[6, 22], [5, 20], [4.4, 18], [3.8, 16]];
const NAME_H = 2.6; // space under a badge for the agent's name
const SIGN_H = 2.4; // how far the room's sign reaches into the room
const MIN_GAP = 5.6; // closest two badges may sit side by side and still fit their names

type Spot = { x: number; y: number; size: number; minPx: number; gapX: number; gapY: number; cols: number; rows: number };

/** Split n agents into rows of at most perRow, shorter rows first. */
function rowsOf(n: number, perRow: number) {
  const count = Math.ceil(n / perRow);
  const base = Math.floor(n / count);
  return Array.from({ length: count }, (_, i) => base + (i >= count - (n % count) ? 1 : 0));
}

/** Where n agents stand inside a room: the biggest badges that still fit between its walls. */
function arrange(room: RoomId, n: number): Spot[] {
  const r = ROOMS[room];
  const w = r.w - 1.5; // stay clear of the walls
  const h = r.h / MAP_RATIO - SIGN_H;
  let best: Spot[] = [];
  for (const [size, minPx] of BADGE_SIZES) {
    const tight = Math.max(size + 1, MIN_GAP);
    const gapY = size + NAME_H;
    const perRow = Math.max(1, Math.floor((w - size) / tight) + 1);
    const rows = rowsOf(n, perRow);
    // a single row spreads out across the room, which also gives each agent a bigger tap area
    const gapX = rows.length === 1 ? Math.min(13, Math.max(tight, r.w / rows[0])) : tight;
    const blockH = (rows.length - 1) * gapY + size + NAME_H;
    const top = SIGN_H / 2 - blockH / 2 + size / 2; // first row's centre, from the room's centre
    best = rows.flatMap((len, row) =>
      Array.from({ length: len }, (_, col) => ({
        x: r.x + (col - (len - 1) / 2) * gapX,
        y: r.y + (top + row * gapY) * MAP_RATIO,
        size, minPx, gapX, gapY, cols: len, rows: rows.length,
      })),
    );
    if (blockH <= h + 0.6) break;
  }
  return best;
}

const vars = (v: Record<string, string | number>) => v as CSSProperties;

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
  const [full, setFull] = useState(false); // the 3D station fills the whole window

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

  // while the station fills the window, the page behind it doesn't scroll
  useEffect(() => {
    if (!full) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = was; };
  }, [full]);

  const placed = useMemo(() => {
    const groups: Partial<Record<RoomId, string[]>> = {};
    for (const a of world.agents) (groups[station(a.status).room] ??= []).push(a.id);
    const spots: Partial<Record<RoomId, Spot[]>> = {};
    for (const room of ROOM_IDS) if (groups[room]) spots[room] = arrange(room, groups[room]!.length);
    return world.agents.map((a) => {
      const st = station(a.status);
      return { ...a, st, spot: spots[st.room]![groups[st.room]!.indexOf(a.id)] };
    });
  }, [world.agents]);

  const busyRooms = new Set(world.agents.filter((a) => a.status !== "idle").map((a) => station(a.status).room));
  const sel = placed.find((a) => a.id === selected) ?? null;
  const events = sel ? world.events.filter((e) => e.agentId === sel.id) : world.events;

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
      <div className="space-y-3">
        {world.pendingReviews > 0 && (
          <Link href="/reviews" className="flex items-center gap-3 border-l-2 border-[var(--amber)] bg-[var(--amber)]/10 px-4 py-2.5 text-sm text-amber-100 transition hover:bg-[var(--amber)]/20" style={{ clipPath: "polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)" }}>
            <span className="status-dot" style={{ background: "var(--amber)", boxShadow: "0 0 10px var(--amber)" }} />
            <span className="font-mono text-[11px] uppercase tracking-widest text-[var(--amber)]">Review queue</span>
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
          <div className={full ? "fixed inset-0 z-[70] bg-[#03030c]" : "hud-frame relative aspect-[3/4] w-full overflow-hidden border border-zinc-800 bg-[#03030c] shadow-[0_0_60px_-20px_var(--accent)] sm:aspect-[16/10]"}>
            <Lab3D agents={world.agents} reviews={world.pendingReviews} ops={world.ops} selected={selected} onSelect={setSelected} onFail={() => { setFull(false); pickView("2d"); }} full={full} onFull={setFull} />
          </div>
        ) : (
        <div className="station-map-wrap space-y-3">
          <div className="station-map hud-frame border border-zinc-800 shadow-[0_0_60px_-20px_var(--accent)]">
            {/* eslint-disable-next-line @next/next/no-img-element -- one fixed picture from /public */}
            <img src="/ui/station-map.webp" alt="" width={1600} height={1195} decoding="async" draggable={false} className="station-map-art" />
            <div className="map-scan" aria-hidden="true" />

            {/* busy rooms light up, quiet rooms stay dim */}
            {ROOM_IDS.map((key) => {
              const r = ROOMS[key];
              const w = r.w + 2.4;
              const h = r.h + 2.4 * MAP_RATIO;
              const left = r.x - w / 2;
              const top = r.y - h / 2;
              const boxStyle = { left: `${left}%`, top: `${top}%`, width: `${w}%`, height: `${h}%` };
              return (
                <div key={key} aria-hidden="true" className="map-room" data-busy={busyRooms.has(key)} style={vars({ ...boxStyle, "--c": r.color })}>
                  <div className="map-room-lit" style={{ backgroundSize: `${10000 / w}% ${10000 / h}%`, backgroundPosition: `${(left / (100 - w)) * 100}% ${(top / (100 - h)) * 100}%` }} />
                  <div className="map-room-glow" />
                </div>
              );
            })}

            {/* room signs, on each room's top wall */}
            {ROOM_IDS.map((key) => {
              const r = ROOMS[key];
              const on = busyRooms.has(key);
              const href = ROOM_PAGE[key];
              const style = vars({ left: `${r.x}%`, "--wall": `${r.y - r.h / 2}%`, "--c": r.color });
              const inner = (
                <>
                  <span className="map-sign-hex"><RoomIcon id={key} size={64} fill /></span>
                  <span className="map-sign-name">{r.name}{href && <span aria-hidden="true" className="map-sign-go">›</span>}</span>
                </>
              );
              return href ? (
                <Link key={key} href={href} className="map-sign" data-busy={on} style={style} title={`${r.name}: ${r.job}`} aria-label={`Open ${r.name}${on ? " (busy)" : ""}`}>{inner}</Link>
              ) : (
                <div key={key} className="map-sign" data-busy={on} style={style} title={`${r.name}: ${r.job}`}>{inner}</div>
              );
            })}

            {/* agents */}
            {placed.map((a, i) => {
              const active = a.status !== "idle";
              const p = a.spot;
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelected(selected === a.id ? null : a.id)}
                  aria-pressed={selected === a.id}
                  className="map-agent"
                  data-active={active}
                  data-selected={selected === a.id}
                  style={vars({
                    left: `${p.x}%`, top: `${p.y}%`, "--c": a.st.color,
                    "--s": `max(${p.minPx}px, ${p.size}cqw)`,
                    "--gx": p.cols > 1 ? `${p.gapX}cqw` : "44px",
                    "--gy": p.rows > 1 ? `${p.gapY}cqw` : "44px",
                    "--name-w": p.cols > 1 ? `${p.gapX}cqw` : "14cqw",
                  })}
                  title={`${a.name}: ${a.st.verb}${a.detail ? ` — ${a.detail}` : ""}`}
                >
                  <span className="map-agent-badge" style={{ animationDelay: `${(i % 5) * -0.7}s` }}>
                    {active && <span className="map-agent-ping" />}
                    <AgentIcon name={a.name} emoji={a.emoji} size={64} fill />
                  </span>
                  <span className="map-agent-name">{a.name}</span>
                </button>
              );
            })}

            {placed.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center text-sm text-zinc-200">
                <span className="bg-zinc-950/85 px-4 py-3">The station is empty. Make an agent to bring it to life.</span>
              </div>
            )}
          </div>

          {/* On a small map there is no room for names, so the crew is listed underneath. */}
          {placed.length > 0 && (
            <div className="map-crew">
              {placed.map((a) => {
                const active = a.status !== "idle";
                return (
                  <button key={a.id} type="button" onClick={() => setSelected(selected === a.id ? null : a.id)} aria-pressed={selected === a.id}
                    className={`flex min-h-11 items-center gap-2 border px-2.5 text-left text-sm ${selected === a.id ? "border-white bg-zinc-800/80 text-white" : "border-zinc-800 bg-zinc-950/60 text-zinc-200"}`}>
                    <AgentIcon name={a.name} emoji={a.emoji} size={26} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold leading-tight">{a.name}</span>
                      <span className="block truncate text-xs leading-tight" style={{ color: active ? a.st.color : "#8983b8" }}>{active ? a.st.name : "Off duty"}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        )}
        <p className="font-mono text-[11px] text-zinc-500"><span className="text-[var(--cyan)]">● LIVE</span> · {view === "3d" ? "updates every few seconds · drag to look around · pinch or scroll to zoom · tap a room, an agent or a screen to fly to it" : "tap an agent to follow it · tap a room sign to open that room"}</p>
      </div>

      {/* side panel */}
      <aside className="card flex max-h-[34rem] flex-col p-4">
        {sel ? (
          <div className="mb-3 border-b border-zinc-800 pb-3">
            <div className="flex items-center justify-between">
              <div className="flex min-w-0 items-center gap-2.5 font-display text-xl font-bold uppercase tracking-wide"><AgentIcon name={sel.name} emoji={sel.emoji} size={36} /><span className="truncate">{sel.name}</span></div>
              <button onClick={() => setSelected(null)} className="text-xs text-zinc-500 hover:text-zinc-200">all agents</button>
            </div>
            <p className="text-sm text-zinc-400">{sel.role || "No role yet"}</p>
            <p className="mt-2 flex items-center gap-1.5 text-sm" style={{ color: sel.st.color }}>
              <RoomIcon id={sel.st.room} size={20} /><span>{sel.st.verb} · {sel.st.name}</span>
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
                  <span title={st.name} className="inline-flex"><RoomIcon id={st.room} size={18} /></span>
                  {!sel && <AgentTag name={e.name} emoji={e.emoji} size={16} className="font-semibold text-zinc-300" />}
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
