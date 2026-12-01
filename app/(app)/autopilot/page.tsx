"use client";

import { useEffect, useRef, useState } from "react";
import { AgentIcon } from "@/components/icons";

type Item = { id: string; kind: string; text: string; at?: string; name: string; emoji: string };
type Agent = { id: string; name: string; emoji: string; status: string; statusDetail: string };
type Run = { id: string; status: string; startedAt: string; endsAt: string; turns: number; log: string[] };

const KIND: Record<string, { label: string; color: string }> = {
  thought: { label: "THINKING", color: "#c9b8ff" },
  tool: { label: "TOOL", color: "#ffb020" },
  status: { label: "STATUS", color: "#8983b8" },
  reply: { label: "SAID", color: "#e7e5fb" },
  say: { label: "SAYS", color: "#c9b8ff" },
  finding: { label: "FINDING", color: "#3ff0ff" },
  bug: { label: "BUG", color: "#ff4d6d" },
  idea: { label: "IDEA", color: "#4ade80" },
  vote: { label: "VOTE", color: "#ffb020" },
  lesson: { label: "LESSON", color: "#4ade80" },
  skill: { label: "SKILL", color: "#3ff0ff" },
  fact: { label: "FACT", color: "#c9b8ff" },
  preference: { label: "PREF", color: "#f472b6" },
};

const TABS = ["thinking", "council", "learned"] as const;
type Tab = (typeof TABS)[number];

export default function AutopilotPage() {
  const [run, setRun] = useState<Run | null>(null);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [thoughts, setThoughts] = useState<Item[]>([]);
  const [posts, setPosts] = useState<Item[]>([]);
  const [learned, setLearned] = useState<Item[]>([]);
  const [tab, setTab] = useState<Tab>("thinking");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(Date.now());
  const [daily, setDailyState] = useState<boolean | null>(null);
  const newest = useRef<string | null>(null);
  const runId = useRef<string | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const u = `/api/autopilot${newest.current ? `?since=${encodeURIComponent(newest.current)}` : ""}`;
        const r = await fetch(u, { cache: "no-store" }).then((x) => x.json());
        if (stop) return;
        if (r.run?.id !== runId.current) { runId.current = r.run?.id ?? null; newest.current = null; setThoughts([]); }
        setRun(r.run); setAgents(r.agents ?? []); if (typeof r.daily === "boolean") setDailyState((d) => d ?? r.daily); setPosts(r.posts ?? []); setLearned(r.learned ?? []);
        if (r.thoughts?.length) {
          newest.current = r.thoughts[r.thoughts.length - 1].at;
          setThoughts((old) => [...[...r.thoughts].reverse(), ...old].slice(0, 400));
        }
      } catch { /* try again next tick */ }
    };
    tick();
    const t = setInterval(tick, 2000);
    const c = setInterval(() => setNow(Date.now()), 500);
    return () => { stop = true; clearInterval(t); clearInterval(c); };
  }, []);

  const running = run?.status === "running";
  const left = run ? Math.max(0, Math.round((new Date(run.endsAt).getTime() - now) / 1000)) : 0;

  async function start() {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/autopilot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ minutes: 3 }) }).then((x) => x.json());
      if (r.error) setErr(r.error);
      else { newest.current = null; setThoughts([]); }
    } catch { setErr("Couldn't reach Brain. Try again."); }
    setBusy(false);
  }

  async function toggleDaily() {
    const next = !daily;
    setDailyState(next);
    await fetch("/api/autopilot", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ daily: next }) }).catch(() => setDailyState(!next));
  }

  const list = tab === "thinking" ? thoughts : tab === "council" ? [...posts].reverse() : [...learned].reverse();
  const counts = { thinking: thoughts.filter((t) => t.kind !== "status").length, council: posts.length, learned: learned.length };

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-8">
      <div>
        <div className="eyebrow mb-1">Station · Autopilot</div>
        <h1 className="font-display text-4xl font-bold md:text-5xl">Crew <span className="accent-text">on their own</span></h1>
        <p className="text-sm text-zinc-400">The whole crew works for 3 minutes with nobody steering. Each one takes their Embervale issue, reads the real code, posts concrete fixes and argues it out with the others. Runs on Claude Haiku, the cheapest model (Yume uses Opus). A few cents per session.</p>
      </div>

      <section className="card flex flex-wrap items-center gap-4 p-4">
        <button onClick={start} disabled={busy || running}
          className="btn btn-primary min-h-11 px-5 text-base disabled:opacity-50">
          {running ? "Crew is working…" : busy ? "Starting…" : "Start 3 minutes"}
        </button>
        <div className="font-mono text-sm">
          {running ? <span className="text-[#4ade80]">● LIVE · {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left</span>
            : run ? <span className="text-zinc-400">○ Last session finished · {run.turns} turns</span>
            : <span className="text-zinc-500">○ No session yet</span>}
        </div>
        <label className="ml-auto flex min-h-11 cursor-pointer items-center gap-2 text-sm text-zinc-300">
          <input type="checkbox" className="h-5 w-5" checked={!!daily} disabled={daily === null} onChange={toggleDaily} />
          Work on their own every day
        </label>
        {err && <p className="w-full text-sm text-[#ff4d6d]">{err}</p>}
        {run?.log?.length ? <p className="w-full text-xs text-[#ffb020]">Problems: {run.log.slice(-3).join(" · ")}</p> : null}
      </section>

      <section className="flex flex-wrap gap-2">
        {agents.map((a) => {
          const on = a.status !== "idle";
          return (
            <div key={a.id} className="card flex min-w-0 max-w-full items-center gap-2 px-3 py-2 text-sm sm:max-w-[16rem]">
              <AgentIcon name={a.name} emoji={a.emoji} size={32} />
              <div className="min-w-0">
                <b>{a.name}</b>
                <span className="block truncate text-[11px]" style={{ color: on ? "#4ade80" : "#8983b8" }}>{on ? a.statusDetail || a.status : "idle"}</span>
              </div>
            </div>
          );
        })}
      </section>

      <section className="card p-4">
        <div className="mb-3 flex gap-1 border-b border-zinc-800" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`min-h-11 px-3 font-display text-base font-bold uppercase tracking-widest ${tab === t ? "border-b-2 border-[var(--accent,#3ff0ff)] text-white" : "text-zinc-500"}`}>
              {t === "thinking" ? "Thinking" : t === "council" ? "Talking" : "Learned"} <span className="font-mono text-zinc-500">{counts[t]}</span>
            </button>
          ))}
        </div>
        {list.length === 0 && <p className="py-6 text-center text-sm text-zinc-500">{running ? "Waiting for the first words…" : "Press start to watch the crew work."}</p>}
        <ol className="max-h-[60vh] space-y-2.5 overflow-y-auto pr-1">
          {list.map((i) => {
            const k = KIND[i.kind] ?? KIND.thought;
            return (
              <li key={i.id} className="flex gap-2.5 text-sm">
                <AgentIcon name={i.name} emoji={i.emoji} size={24} className="mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <b className="text-xs">{i.name}</b>
                    <span className="font-mono text-[10px] tracking-widest" style={{ color: k.color }}>{k.label}</span>
                    {i.at && <span className="font-mono text-[10px] text-zinc-600">{new Date(i.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span>}
                  </div>
                  <p className={`whitespace-pre-wrap break-words ${i.kind === "status" || i.kind === "tool" ? "text-zinc-500" : "text-zinc-200"}`}>{i.text}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
