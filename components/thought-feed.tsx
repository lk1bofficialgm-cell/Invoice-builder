"use client";

import { useEffect, useRef, useState } from "react";

type T = { id: string; kind: string; text: string; at: string };
const STYLE: Record<string, { label: string; color: string }> = {
  thought: { label: "THINKING", color: "#c9b8ff" },
  plan: { label: "PLAN", color: "#3ff0ff" },
  decision: { label: "DECIDED", color: "#4ade80" },
  tool: { label: "TOOL", color: "#ffb020" },
  status: { label: "STATUS", color: "#8983b8" },
  reply: { label: "SAID", color: "#e7e5fb" },
};

/** The agent's thinking feed, updated live (polls every 1.5s). */
export function ThoughtFeed({ agentId, name }: { agentId: string; name: string }) {
  const [items, setItems] = useState<T[]>([]);
  const [live, setLive] = useState(false);
  const [showStatus, setShowStatus] = useState(true);
  const newest = useRef<string | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const u = `/api/agents/${agentId}/thoughts${newest.current ? `?after=${encodeURIComponent(newest.current)}` : ""}`;
        const r = await fetch(u).then((x) => x.json());
        if (stop) return;
        if (r.thoughts.length) {
          newest.current = r.thoughts[0].at;
          setItems((old) => [...r.thoughts, ...old].slice(0, 300));
        }
        setLive(!!r.agent && r.agent.status !== "idle" && Date.now() - new Date(r.agent.statusAt).getTime() < 15 * 60000);
      } catch { /* try again next tick */ }
    };
    tick();
    const t = setInterval(tick, 1500);
    return () => { stop = true; clearInterval(t); };
  }, [agentId]);

  const shown = items.filter((i) => showStatus || i.kind !== "status");
  return (
    <section className="card p-5" id="thoughts">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="font-display font-bold">Thinking feed</h2>
        <span className="font-mono text-[11px] tracking-widest" style={{ color: live ? "#4ade80" : "#8983b8" }}>
          {live ? "● LIVE" : "○ QUIET"}
        </span>
        <label className="ml-auto flex items-center gap-1.5 text-xs text-zinc-400">
          <input type="checkbox" checked={showStatus} onChange={(e) => setShowStatus(e.target.checked)} /> show status changes
        </label>
      </div>
      <div className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
        {shown.map((i) => {
          const s = STYLE[i.kind] ?? STYLE.thought;
          return (
            <div key={i.id} className="flex gap-3 text-sm">
              <span className="w-16 shrink-0 pt-0.5 font-mono text-[10px] tracking-widest" style={{ color: s.color }}>{s.label}</span>
              <p className={`min-w-0 flex-1 whitespace-pre-wrap break-words ${i.kind === "status" ? "text-zinc-500" : "text-zinc-200"}`}>{i.text}</p>
              <span className="shrink-0 font-mono text-[10px] text-zinc-600">{new Date(i.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>
            </div>
          );
        })}
        {shown.length === 0 && (
          <p className="text-sm text-zinc-500">
            Nothing yet. {name}&apos;s thinking shows up here as it works: in-app chats stream it automatically, and in Claude Code it posts with the think tool.
          </p>
        )}
      </div>
    </section>
  );
}
