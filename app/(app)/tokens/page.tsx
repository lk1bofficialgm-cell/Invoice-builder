import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AgentIcon } from "@/components/icons";
import { fresh, modelLabel, PRICES, vaultReport } from "@/lib/brain/usage";
import { CREW_REVIEW, KURA_NOTES, type Verdict } from "@/lib/brain/crew-review";

export const dynamic = "force-dynamic";

// Colours (checked for colour-blind separation on the dark surface)
const C_CODE = "#1fae9c"; // Claude Code work
const C_STATION = "#9a7cf0"; // the station's own API
const C_HF = "#d9a23a"; // Higgsfield credits
const VERDICT: Record<Verdict, { label: string; color: string; mark: string }> = {
  keep: { label: "Keep", color: "#4ade80", mark: "●" },
  merge: { label: "Merge", color: "#f5b942", mark: "◐" },
  cut: { label: "Cut", color: "#ff5d73", mark: "○" },
};

const n = (x: number) => x.toLocaleString("en-US");
function short(x: number) {
  if (x >= 1e9) return `${(x / 1e9).toFixed(2)}B`;
  if (x >= 1e6) return `${(x / 1e6).toFixed(x >= 1e8 ? 0 : 1)}M`;
  if (x >= 1e3) return `${(x / 1e3).toFixed(x >= 1e5 ? 0 : 1)}K`;
  return String(Math.round(x));
}
const usd = (x: number) => (x >= 100 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`);
function ago(d?: Date | null) {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

export default async function TokenVaultPage() {
  const v = await vaultReport(14);
  const agentStats = await prisma.agent.findMany({
    select: {
      name: true, emoji: true, model: true, effort: true,
      _count: { select: { memories: true, skills: { where: { status: "approved" } }, reviews: { where: { status: "approved" } } } },
    },
  });
  const kura = agentStats.find((a) => a.name === "Kura");
  const statsOf = (name: string) => agentStats.find((a) => a.name === name);
  const burnOf = (name: string) => v.who.find((w) => w.name === name);

  const code = v.totals["claude-code"], station = v.totals["station"], hfTot = v.totals["higgsfield"];
  const allFresh = (code ? fresh(code) : 0) + (station ? fresh(station) : 0);
  const allRead = (code?.cacheRead ?? 0) + (station?.cacheRead ?? 0);
  const allUsd = (code?.usd ?? 0) + (station?.usd ?? 0);
  const cacheShare = allRead + allFresh ? Math.round((allRead / (allRead + allFresh)) * 100) : 0;
  const commander = burnOf("Commander");
  const commanderShare = commander && allFresh ? Math.round((fresh(commander) / allFresh) * 100) : 0;
  const hfLeft = v.settings?.hfCredits;
  const apiProblem = v.settings?.apiStatus ?? "";
  const budget = v.settings?.tokenBudgetDaily ?? 0;
  const today = fresh(v.last24);

  // Daily chart: fresh tokens per day, Claude Code + station stacked
  const W = 760, H = 220, PADL = 52, PADB = 26, PADT = 10;
  const dayVals = v.days.map((d) => ({ day: d.day, code: d.src["claude-code"] ? fresh(d.src["claude-code"]) : 0, station: d.src["station"] ? fresh(d.src["station"]) : 0, hf: d.src["higgsfield"]?.credits ?? 0 }));
  const maxDay = Math.max(1, ...dayVals.map((d) => d.code + d.station));
  const niceMax = (() => { const p = 10 ** Math.floor(Math.log10(maxDay)); const m = Math.ceil(maxDay / p); return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; })();
  const bw = (W - PADL) / dayVals.length;
  const y = (val: number) => PADT + (H - PADT - PADB) * (1 - val / niceMax);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * niceMax);
  const maxWho = Math.max(1, ...v.who.map((w) => fresh(w)));
  const maxHf = Math.max(1, ...dayVals.map((d) => d.hf));

  const keep = CREW_REVIEW.filter((r) => r.verdict === "keep").map((r) => r.name);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8" style={{ ["--accent" as string]: "#2dd4bf" }}>
      {/* Lobby */}
      <section className="relative overflow-hidden border border-teal-400/30" style={{ minHeight: 300 }}>
        <img src="/ui/rooms/vault-lobby.webp" alt="Kura's Token Vault: a dark station office with glowing charts, vault drawers and a porthole full of stars" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "60% 40%" }} />
        <div className="absolute inset-0 md:hidden" style={{ background: "linear-gradient(180deg, rgba(5,8,14,0.55) 0%, rgba(5,8,14,0.92) 55%, rgba(5,8,14,0.97) 100%)" }} />
        <div className="absolute inset-0 hidden md:block" style={{ background: "linear-gradient(90deg, rgba(5,8,14,0.94) 0%, rgba(5,8,14,0.78) 38%, rgba(5,8,14,0.1) 75%)" }} />
        <div className="relative flex min-h-[300px] flex-col justify-end gap-4 p-5 md:p-8">
          <div className="flex items-center gap-3">
            <AgentIcon name="Kura" emoji="🪙" size={56} />
            <div>
              <div className="eyebrow">Station · Treasury wing</div>
              <h1 className="font-display text-4xl font-bold md:text-6xl">Token <span className="accent-text">Vault</span></h1>
            </div>
          </div>
          <p className="max-w-xl text-sm text-zinc-300 md:text-base">
            Kura counts every token the crew burns, every Higgsfield credit, and what each job was worth. He works on Haiku, the cheapest model, so watching the money never costs much.
          </p>
          <div className="flex flex-wrap gap-2 font-mono text-[11px] tracking-widest">
            <span className="border px-2 py-1" style={{ borderColor: apiProblem ? "#ff5d73" : "#4ade80", color: apiProblem ? "#ff8a9a" : "#86efac" }}>
              {apiProblem ? "▲" : "●"} STATION API · {apiProblem ? apiProblem.toUpperCase() : "WORKING"}
            </span>
            <span className="border border-amber-400/60 px-2 py-1 text-amber-200">◆ HIGGSFIELD · {hfLeft == null ? "NOT CHECKED" : `${hfLeft.toFixed(2)} CREDITS LEFT`}</span>
            <span className="border border-teal-400/60 px-2 py-1 text-teal-200">◈ KURA · {kura ? `${modelLabel(kura.model).toUpperCase()} · ${kura._count.memories} MEMORIES` : "NOT HIRED YET"}</span>
          </div>
        </div>
      </section>

      {/* Headline numbers */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { k: "Fresh tokens, last 24 h", v: short(today), s: budget ? `${Math.round((today / budget) * 100)}% of the ${short(budget)} daily budget` : `${short(v.last24.cacheRead)} cheap cache re-reads on top` },
          { k: "Fresh tokens, last 7 days", v: short(fresh(v.last7)), s: `worth ${usd(v.last7.usd)} at API list prices` },
          { k: "All time", v: short(allFresh), s: `${cacheShare}% of all tokens were cache re-reads` },
          { k: "Higgsfield credits", v: hfLeft == null ? "—" : hfLeft.toFixed(2), s: `${(hfTot?.credits ?? 0).toFixed(1)} spent in total${v.settings?.hfCheckedAt ? `, checked ${ago(v.settings.hfCheckedAt)}` : ""}` },
        ].map((t) => (
          <div key={t.k} className="card p-4">
            <div className="font-mono text-[11px] uppercase tracking-widest text-zinc-400">{t.k}</div>
            <div className="mt-1 font-display text-3xl font-bold tabular-nums text-white md:text-4xl">{t.v}</div>
            <div className="mt-1 text-xs text-zinc-400">{t.s}</div>
          </div>
        ))}
      </section>

      {/* Daily burn */}
      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display text-xl font-bold">Daily burn · last 14 days</h2>
          <div className="flex gap-4 text-xs text-zinc-300">
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5" style={{ background: C_CODE }} />Claude Code work</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5" style={{ background: C_STATION }} />Station&apos;s own API</span>
          </div>
        </div>
        <p className="mb-3 text-xs text-zinc-400">Fresh tokens only (new input, output and cache writes). Hover a bar for the numbers.</p>
        <div className="-mx-1 overflow-x-auto px-1">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[620px]" role="img" aria-label="Fresh tokens per day for the last 14 days, split into Claude Code work and the station's own API">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PADL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" />
              <text x={PADL - 8} y={y(t) + 4} textAnchor="end" fontSize="10" fill="#8b93a7" fontFamily="var(--font-mono), monospace">{short(t)}</text>
            </g>
          ))}
          {dayVals.map((d, i) => {
            const x = PADL + i * bw + bw * 0.18, w = bw * 0.64;
            const hc = (H - PADT - PADB) * (d.code / niceMax), hs = (H - PADT - PADB) * (d.station / niceMax);
            const base = H - PADB;
            return (
              <g key={d.day}>
                <title>{`${d.day}: ${n(d.code)} Claude Code + ${n(d.station)} station = ${n(d.code + d.station)} fresh tokens`}</title>
                <rect x={PADL + i * bw} y={PADT} width={bw} height={H - PADT - PADB} fill="transparent" />
                {hc > 0 && <rect x={x} y={base - hc} width={w} height={Math.max(1, hc)} fill={C_CODE} rx={hs > 0 ? 0 : 3} />}
                {hs > 0 && <rect x={x} y={base - hc - hs - (hc > 0 ? 2 : 0)} width={w} height={Math.max(1, hs)} fill={C_STATION} rx={3} />}
                <text x={PADL + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="10" fill="#8b93a7" fontFamily="var(--font-mono), monospace">{d.day.slice(8)}</text>
              </g>
            );
          })}
          <line x1={PADL} x2={W} y1={H - PADB} y2={H - PADB} stroke="rgba(255,255,255,0.25)" />
        </svg>
        </div>
        <details className="mt-3 text-xs text-zinc-400">
          <summary className="cursor-pointer select-none text-zinc-300">Show as a table</summary>
          <table className="mt-2 w-full font-mono">
            <thead><tr className="text-left text-zinc-500"><th className="py-1">Day</th><th>Claude Code</th><th>Station</th><th>Higgsfield credits</th></tr></thead>
            <tbody>{dayVals.map((d) => <tr key={d.day} className="border-t border-zinc-800"><td className="py-1">{d.day}</td><td>{n(d.code)}</td><td>{n(d.station)}</td><td>{d.hf.toFixed(2)}</td></tr>)}</tbody>
          </table>
        </details>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Who burns what */}
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold">Who burns the tokens</h2>
          <p className="mb-4 text-xs text-zinc-400">
            Fresh tokens per worker, all time. {commanderShare ? <>The Commander (the main Claude Code chat) alone is <b className="text-zinc-200">{commanderShare}%</b>.</> : null}
          </p>
          <ul className="space-y-3">
            {v.who.slice(0, 12).map((w) => {
              const f = fresh(w);
              return (
                <li key={w.name} title={`${w.name}: ${n(f)} fresh tokens, ${n(w.cacheRead)} cache re-reads, ${n(w.calls)} calls`}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <AgentIcon name={w.name} emoji="◆" size={20} />
                      <span className="truncate font-semibold text-zinc-100">{w.name || "Unknown"}</span>
                      <span className="hidden truncate font-mono text-[10px] text-zinc-500 sm:inline">{w.models.map(modelLabel).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-300">{short(f)} <span className="text-zinc-500">· {usd(w.usd)}</span></span>
                  </div>
                  <div className="h-2 w-full bg-zinc-900">
                    <div className="h-2" style={{ width: `${Math.max(1, (f / maxWho) * 100)}%`, background: C_CODE, borderRadius: "0 3px 3px 0" }} />
                  </div>
                </li>
              );
            })}
            {!v.who.length && <li className="text-sm text-zinc-500">Nothing recorded yet.</li>}
          </ul>
          <p className="mt-4 text-[11px] text-zinc-500">Dollar figures are what the same tokens would cost on the Claude API. Claude Code work is paid for by your plan, so these show value and weight, not a bill.</p>
        </section>

        {/* Higgsfield ledger */}
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold">Higgsfield ledger</h2>
          <p className="mb-3 text-xs text-zinc-400">Art and 3D credits, newest first.</p>
          <div className="mb-4 flex items-end gap-1" style={{ height: 56 }} aria-hidden>
            {dayVals.map((d) => (
              <div key={d.day} className="flex-1" title={`${d.day}: ${d.hf.toFixed(2)} credits`} style={{ height: `${Math.max(d.hf ? 6 : 2, (d.hf / maxHf) * 100)}%`, background: d.hf ? C_HF : "rgba(255,255,255,0.08)", borderRadius: "3px 3px 0 0" }} />
            ))}
          </div>
          <ul className="max-h-80 space-y-2 overflow-y-auto pr-1 text-sm">
            {v.hf.map((h) => (
              <li key={h.id} className="flex items-start justify-between gap-3 border-b border-zinc-800/80 pb-2">
                <span className="min-w-0">
                  <span className="block text-zinc-200">{h.note || h.who || "Higgsfield"}</span>
                  <span className="font-mono text-[10px] text-zinc-500">{h.at.toISOString().slice(0, 16).replace("T", " ")}</span>
                </span>
                <span className="shrink-0 font-mono tabular-nums text-amber-200">−{h.credits.toFixed(2)}</span>
              </li>
            ))}
            {!v.hf.length && <li className="text-zinc-500">No credits logged yet.</li>}
          </ul>
        </section>
      </div>

      {/* Crew review */}
      <section className="card p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Crew review · are they worth it?</h2>
          <span className="font-mono text-[11px] tracking-widest text-amber-200">PROPOSAL · WAITING FOR YOUR OK</span>
        </div>
        <p className="mb-4 text-xs text-zinc-400">Judged on what each one actually shipped in the game and the station, what it cost, and whether another seat already covers the job.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                <th className="py-2 pr-3">Crew member</th><th className="pr-3">Verdict</th><th className="pr-3">Shipped</th><th className="pr-3 text-right">Fresh tokens</th><th className="pr-3 text-right">Memories</th><th className="pr-3 text-right">Skills / jobs OK&apos;d</th><th>Why</th>
              </tr>
            </thead>
            <tbody>
              {CREW_REVIEW.map((r) => {
                const s = statsOf(r.name), b = burnOf(r.name), vd = VERDICT[r.verdict];
                return (
                  <tr key={r.name} className="border-t border-zinc-800 align-top">
                    <td className="py-3 pr-3">
                      <span className="flex items-center gap-2"><AgentIcon name={r.name} emoji={s?.emoji ?? "?"} size={28} /><span><b className="text-zinc-100">{r.name}</b><span className="block font-mono text-[10px] text-zinc-500">{s ? `${modelLabel(s.model)} · ${s.effort}` : ""}</span></span></span>
                    </td>
                    <td className="pr-3 pt-3"><span className="whitespace-nowrap border px-2 py-0.5 font-mono text-[11px] tracking-widest" style={{ borderColor: vd.color, color: vd.color }}>{vd.mark} {vd.label.toUpperCase()}{r.into ? ` → ${r.into.toUpperCase()}` : ""}</span></td>
                    <td className="pr-3 pt-3 text-zinc-300">{r.shipped}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{b ? short(fresh(b)) : "—"}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{s?._count.memories ?? 0}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{s ? `${s._count.skills} / ${s._count.reviews}` : "—"}</td>
                    <td className="pt-3 text-zinc-400">{r.why}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="border border-zinc-800 p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-widest text-zinc-400">Proposed crew: 10 → 6</div>
            <div className="flex flex-wrap gap-3">
              {[...keep, "Kura"].map((name) => (
                <span key={name} className="flex items-center gap-2 border border-zinc-700 px-2 py-1 text-sm"><AgentIcon name={name} emoji="◆" size={22} />{name}</span>
              ))}
            </div>
            <p className="mt-3 text-xs text-zinc-400">Merged members hand their memories and skills to the one taking over, and a backup is saved first. Nothing changes until you say so.</p>
          </div>
          <div className="border border-zinc-800 p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-widest text-zinc-400">What a run would cost on the station API</div>
            <ul className="space-y-1 font-mono text-xs text-zinc-300">
              {Object.entries(PRICES).map(([id, p]) => (
                <li key={id} className="flex justify-between gap-2"><span>{p.label}</span><span className="text-zinc-500">${p.in} in · ${p.out} out per 1M tokens</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Kura's notes */}
      <section className="card p-5">
        <div className="mb-3 flex items-center gap-3">
          <AgentIcon name="Kura" emoji="🪙" size={32} />
          <h2 className="font-display text-xl font-bold">Kura&apos;s notes</h2>
        </div>
        <ol className="space-y-2 text-sm text-zinc-300">
          {KURA_NOTES.map((t, i) => (
            <li key={i} className="flex gap-3"><span className="font-mono text-teal-300">{String(i + 1).padStart(2, "0")}</span><span>{t}</span></li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          {kura && <Link href={`/agents`} className="btn-secondary min-h-11 px-4">Open the crew</Link>}
          <Link href="/treasury" className="btn-secondary min-h-11 px-4">Treasury (money)</Link>
        </div>
        <p className="mt-4 text-[11px] text-zinc-500">
          Station calls are recorded the moment they happen. Claude Code work and Higgsfield spend are added by the Commander with the log_usage tool. Total value recorded so far: {usd(allUsd)}.
        </p>
      </section>
    </div>
  );
}
