import Link from "next/link";
import { AgentIcon } from "./icons";
import type { Learning, Check } from "@/lib/brain/learning";

const STATE = {
  ok: { color: "#4ade80", text: "OK", glyph: "✓" },
  warn: { color: "#ffb020", text: "CHECK", glyph: "!" },
  bad: { color: "#ff4d6d", text: "FIX", glyph: "✕" },
} as const;

export function CheckRow({ c }: { c: Check }) {
  const s = STATE[c.state];
  return (
    <li className="flex gap-3 py-2">
      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center font-mono text-[11px] font-bold text-black" style={{ background: s.color }}>{s.glyph}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold">{c.label}</span>
          <span className="font-mono text-[10px] tracking-widest" style={{ color: s.color }}>{s.text}</span>
        </div>
        <p className="text-sm text-zinc-400">{c.detail}</p>
        {c.fix && c.state !== "ok" && <p className="mt-0.5 text-sm" style={{ color: s.color }}>→ {c.fix}</p>}
      </div>
    </li>
  );
}

/** Tiny bar chart of XP gained per day (last 14 days). */
export function XpChart({ daily }: { daily: number[] }) {
  const max = Math.max(1, ...daily);
  return (
    <div>
      <div className="flex h-12 items-end gap-[3px]" aria-label="XP gained each day, last 14 days">
        {daily.map((v, i) => (
          <div key={i} className="flex-1" title={`${v} XP`}
            style={{ height: `${v ? Math.max(8, (v / max) * 100) : 4}%`, background: v ? (i === 13 ? "var(--cyan)" : "var(--accent)") : "#2a2750", boxShadow: v ? "0 0 8px color-mix(in srgb, var(--accent) 60%, transparent)" : "none" }} />
        ))}
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-zinc-500"><span>14 days ago</span><span>today</span></div>
    </div>
  );
}

export function LevelBadge({ level, small }: { level: number; small?: boolean }) {
  return (
    <span className={`inline-grid place-items-center font-display font-bold text-white ${small ? "h-5 min-w-5 px-1 text-xs" : "h-14 w-14 text-3xl"}`}
      style={{ background: "linear-gradient(135deg, var(--accent), #ff3fb4)", clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)" }}>
      {level}
    </span>
  );
}

export function LevelCard({ l, link }: { l: Learning; link?: boolean }) {
  const pct = Math.round((l.into / l.need) * 100);
  const s = STATE[l.health];
  return (
    <section className="card p-5">
      <div className="flex items-center gap-4">
        <LevelBadge level={l.level} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="inline-flex items-center gap-2 font-display text-2xl font-bold leading-tight"><AgentIcon name={l.name} emoji={l.emoji} size={28} />{link ? <Link href={`/agents/${l.agentId}`} className="hover:underline">{l.name}</Link> : l.name}</span>
            <span className="eyebrow">LV {l.level} · {l.rank}</span>
            <span className="ml-auto font-mono text-[11px] tracking-widest" style={{ color: s.color }}>● {l.health === "ok" ? "LEARNING" : l.health === "warn" ? "NEEDS A LOOK" : "PROBLEM"}</span>
          </div>
          <div className="mt-2 h-2 w-full bg-zinc-900">
            <div className="h-full" style={{ width: `${pct}%`, background: "linear-gradient(90deg, var(--accent), var(--cyan))", boxShadow: "0 0 10px var(--accent)" }} />
          </div>
          <div className="mt-1 flex justify-between font-mono text-[11px] text-zinc-400">
            <span>{l.xp} XP total · +{l.xpWeek} this week</span>
            <span>{l.need - l.into} XP to LV {l.level + 1}</span>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <div>
          <div className="label">Where the XP came from</div>
          <ul className="space-y-1 text-sm">
            {l.breakdown.filter((b) => b.count).length === 0 && <li className="text-zinc-500">Nothing yet. No learning, no XP.</li>}
            {l.breakdown.filter((b) => b.count).map((b) => (
              <li key={b.label} className="flex justify-between gap-2">
                <span className={b.count ? "text-zinc-200" : "text-zinc-500"}>{b.label} <span className="font-mono text-zinc-500">×{b.count}</span></span>
                <span className="font-mono text-zinc-400">{b.xp} XP</span>
              </li>
            ))}
          </ul>
          <div className="mt-4"><XpChart daily={l.daily} /></div>
        </div>
        <div>
          <div className="label">Proof: what it learned last</div>
          {l.recentLessons.length === 0 ? (
            <p className="text-sm text-zinc-500">Nothing yet. Teach it something or review its work.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {l.recentLessons.map((m, i) => (
                <li key={i} className="border-l-2 pl-3" style={{ borderColor: m.kind === "lesson" ? "var(--amber)" : "var(--cyan)" }}>
                  <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-500">{m.kind} · from {m.source}</span>
                  <p className="line-clamp-2 text-zinc-200">{m.content}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="mt-5">
        <div className="label">Health checks</div>
        <ul className="divide-y divide-zinc-800/70">{l.checks.filter((c) => c.state !== "ok").map((c) => <CheckRow key={c.id} c={c} />)}</ul>
        <details className="mt-1">
          <summary className="cursor-pointer font-mono text-[11px] tracking-widest text-emerald-400">
            ✓ {l.checks.filter((c) => c.state === "ok").length} of {l.checks.length} checks OK · show
          </summary>
          <ul className="divide-y divide-zinc-800/70">{l.checks.filter((c) => c.state === "ok").map((c) => <CheckRow key={c.id} c={c} />)}</ul>
        </details>
      </div>
    </section>
  );
}
