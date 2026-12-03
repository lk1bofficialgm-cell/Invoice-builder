import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AgentIcon } from "@/components/icons";
import { LiveRefresh } from "@/components/live-refresh";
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
/** Axis labels: whole numbers where possible (20M, 500K) so they stay narrow on phones. */
const axis = (x: number) => (x >= 1e6 && x % 1e6 === 0 ? `${x / 1e6}M` : x >= 1e3 && x % 1e3 === 0 && x < 1e6 ? `${x / 1e3}K` : short(x));
const usd = (x: number) => (x >= 100 ? `$${Math.round(x).toLocaleString("en-US")}` : `$${x.toFixed(2)}`);
function ago(d?: Date | null) {
  if (!d) return "never";
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
const hhmm = (d: Date) => d.toISOString().slice(11, 16);

type Day = { day: string; code: number; station: number; hf: number };

/** Fresh tokens per day as stacked bars. Two sizes: a 7-day phone chart with big labels, a 14-day desktop chart. */
function BurnChart({ days, phone }: { days: Day[]; phone?: boolean }) {
  const W = phone ? 360 : 760, H = phone ? 200 : 220, PADL = phone ? 44 : 52, PADB = phone ? 24 : 26, PADT = 10, FS = phone ? 11 : 10;
  const maxDay = Math.max(1, ...days.map((d) => d.code + d.station));
  const p = 10 ** Math.floor(Math.log10(maxDay)), m = Math.ceil(maxDay / p);
  const top = (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  const bw = (W - PADL) / days.length;
  const y = (v: number) => PADT + (H - PADT - PADB) * (1 - v / top);
  const ticks = (phone ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => f * top);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Fresh tokens per day for the last ${days.length} days, split into Claude Code work and the station's own API`}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PADL} x2={W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,0.07)" />
          <text x={PADL - 6} y={y(t) + 4} textAnchor="end" fontSize={FS} fill="#8b93a7" fontFamily="var(--font-mono), monospace">{axis(t)}</text>
        </g>
      ))}
      {days.map((d, i) => {
        const x = PADL + i * bw + bw * 0.18, w = bw * 0.64, base = H - PADB;
        const hc = (H - PADT - PADB) * (d.code / top), hs = (H - PADT - PADB) * (d.station / top);
        return (
          <g key={d.day}>
            <title>{`${d.day}: ${n(d.code)} Claude Code + ${n(d.station)} station = ${n(d.code + d.station)} fresh tokens`}</title>
            <rect x={PADL + i * bw} y={PADT} width={bw} height={H - PADT - PADB} fill="transparent" />
            {hc > 0 && <rect x={x} y={base - hc} width={w} height={Math.max(1, hc)} fill={C_CODE} rx={hs > 0 ? 0 : 3} />}
            {hs > 0 && <rect x={x} y={base - hc - hs - (hc > 0 ? 2 : 0)} width={w} height={Math.max(1, hs)} fill={C_STATION} rx={3} />}
            <text x={PADL + i * bw + bw / 2} y={H - 7} textAnchor="middle" fontSize={FS} fill="#8b93a7" fontFamily="var(--font-mono), monospace">{d.day.slice(8)}</text>
          </g>
        );
      })}
      <line x1={PADL} x2={W} y1={H - PADB} y2={H - PADB} stroke="rgba(255,255,255,0.25)" />
    </svg>
  );
}

export default async function TokenVaultPage() {
  const v = await vaultReport(14);
  const agentStats = await prisma.agent.findMany({
    select: {
      name: true, emoji: true, model: true, effort: true, isBuilder: true,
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
  const hourFresh = fresh(v.hour), windowFresh = fresh(v.window5);
  const perMin = Math.round(hourFresh / 60);
  const lastLimit = v.limits[0];

  const dayVals: Day[] = v.days.map((d) => ({ day: d.day, code: d.src["claude-code"] ? fresh(d.src["claude-code"]) : 0, station: d.src["station"] ? fresh(d.src["station"]) : 0, hf: d.src["higgsfield"]?.credits ?? 0 }));
  const maxWho = Math.max(1, ...v.who.map((w) => fresh(w)));
  const maxHf = Math.max(1, ...dayVals.map((d) => d.hf));

  const merged = CREW_REVIEW.filter((r) => r.verdict !== "keep");
  const mergeDone = merged.every((r) => !statsOf(r.name));
  const keep = CREW_REVIEW.filter((r) => r.verdict === "keep").map((r) => r.name);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-4 md:space-y-6 md:p-8" style={{ ["--accent" as string]: "#2dd4bf" }}>
      {/* Lobby */}
      <section className="relative overflow-hidden border border-teal-400/30">
        <img src="/ui/rooms/vault-lobby.webp" alt="" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "62% 30%" }} />
        <div className="absolute inset-0 md:hidden" style={{ background: "linear-gradient(180deg, rgba(5,8,14,0.35) 0%, rgba(5,8,14,0.9) 48%, rgba(5,8,14,0.97) 100%)" }} />
        <div className="absolute inset-0 hidden md:block" style={{ background: "linear-gradient(90deg, rgba(5,8,14,0.94) 0%, rgba(5,8,14,0.78) 38%, rgba(5,8,14,0.1) 75%)" }} />
        <div className="relative flex flex-col justify-end gap-3 p-4 pt-28 md:min-h-[300px] md:gap-4 md:p-8 md:pt-8">
          <div className="flex items-center gap-3">
            <AgentIcon name="Kura" emoji="🪙" size={52} />
            <div className="min-w-0">
              <div className="eyebrow">Station · Treasury wing</div>
              <h1 className="font-display text-4xl font-bold leading-none md:text-6xl">Token <span className="accent-text">Vault</span></h1>
            </div>
          </div>
          <p className="max-w-xl text-sm text-zinc-300 md:text-base">
            Kura counts every token and credit you spend and what each job was worth. He runs on Haiku, the cheapest model, so watching costs almost nothing.
          </p>
          <div className="flex flex-wrap gap-2 font-mono text-[11px] tracking-wider">
            <span className="border px-2 py-1" style={{ borderColor: apiProblem ? "#ff5d73" : "#4ade80", color: apiProblem ? "#ff8a9a" : "#86efac" }}>
              {apiProblem ? "▲" : "●"} STATION API: {apiProblem ? apiProblem.toUpperCase() : "WORKING"}
            </span>
            <span className="border border-amber-400/60 px-2 py-1 text-amber-200">◆ HIGGSFIELD: {hfLeft == null ? "NOT CHECKED" : `${hfLeft.toFixed(2)} LEFT`}</span>
          </div>
        </div>
      </section>

      {/* Live now */}
      <section className="card p-4 md:p-5" aria-labelledby="live-h">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="live-h" className="font-display text-xl font-bold">Spending right now</h2>
          <LiveRefresh seconds={30} syncedAt={v.syncedAt ? v.syncedAt.toISOString() : null} />
        </div>
        <div className="grid grid-cols-2 gap-px bg-zinc-800/80 md:grid-cols-4">
          {[
            { k: "Last 60 minutes", v: short(hourFresh), s: perMin ? `about ${short(perMin)} a minute` : "nothing running" },
            { k: "Last 5 hours", v: short(windowFresh), s: "the size of Claude Code's usage window" },
            { k: "Last 24 hours", v: short(today), s: budget ? `${Math.round((today / budget) * 100)}% of your ${short(budget)} day budget` : `worth ${usd(v.last24.usd)} at API prices` },
            { k: "Last usage limit", v: lastLimit ? hhmm(lastLimit.at) : "—", s: lastLimit ? `${lastLimit.note || "hit"} · ${ago(lastLimit.at)}` : "none recorded" },
          ].map((t) => (
            <div key={t.k} className="bg-[rgba(8,10,20,0.92)] p-3 md:p-4">
              <div className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">{t.k}</div>
              <div className="mt-1 font-display text-3xl font-bold tabular-nums text-white">{t.v}</div>
              <div className="mt-0.5 text-[11px] leading-snug text-zinc-400">{t.s}</div>
            </div>
          ))}
        </div>
        {budget > 0 && (
          <div className="mt-3">
            <div className="mb-1 flex justify-between font-mono text-[10px] uppercase tracking-widest text-zinc-400"><span>Today vs budget</span><span>{short(today)} / {short(budget)}</span></div>
            <div className="h-2.5 w-full bg-zinc-900" role="progressbar" aria-valuenow={Math.min(100, Math.round((today / budget) * 100))} aria-valuemin={0} aria-valuemax={100} aria-label="Fresh tokens today against the daily budget">
              <div className="h-2.5" style={{ width: `${Math.min(100, (today / budget) * 100)}%`, background: today > budget ? "#ff5d73" : today > budget * 0.8 ? "#f5b942" : C_CODE }} />
            </div>
          </div>
        )}
        <p className="mt-3 text-[11px] text-zinc-500">Counts fresh tokens: new input, output and cache writes. Claude Code work syncs every 2 minutes while a session runs; station calls are counted the moment they happen. This page refreshes itself every 30 seconds.</p>
      </section>

      {/* Totals */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { k: "Last 7 days", v: short(fresh(v.last7)), s: `worth ${usd(v.last7.usd)} at API prices` },
          { k: "All time", v: short(allFresh), s: `${cacheShare}% of all tokens were cheap re-reads` },
          { k: "Value recorded", v: usd(allUsd), s: "at Claude API list prices" },
          { k: "Higgsfield credits", v: hfLeft == null ? "—" : hfLeft.toFixed(2), s: `${(hfTot?.credits ?? 0).toFixed(1)} spent${v.settings?.hfCheckedAt ? `, checked ${ago(v.settings.hfCheckedAt)}` : ""}` },
        ].map((t) => (
          <div key={t.k} className="card p-3 md:p-4">
            <div className="font-mono text-[10px] uppercase tracking-widest text-zinc-400">{t.k}</div>
            <div className="mt-1 font-display text-2xl font-bold tabular-nums text-white md:text-4xl">{t.v}</div>
            <div className="mt-1 text-[11px] leading-snug text-zinc-400">{t.s}</div>
          </div>
        ))}
      </section>

      {/* Daily burn */}
      <section className="card p-4 md:p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Daily burn<span className="text-zinc-400"><span className="md:hidden"> · 7 days</span><span className="hidden md:inline"> · 14 days</span></span></h2>
          <div className="flex gap-4 text-xs text-zinc-300">
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5" style={{ background: C_CODE }} />Claude Code</span>
            <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5" style={{ background: C_STATION }} />Station API</span>
          </div>
        </div>
        <div className="md:hidden"><BurnChart days={dayVals.slice(-7)} phone /></div>
        <div className="hidden md:block"><BurnChart days={dayVals} /></div>
        <details className="mt-2 text-xs text-zinc-400">
          <summary className="min-h-11 cursor-pointer select-none py-3 text-zinc-300">Show as a table</summary>
          <table className="w-full font-mono">
            <thead><tr className="text-left text-zinc-500"><th className="py-1">Day</th><th>Claude Code</th><th>Station</th><th className="text-right">Credits</th></tr></thead>
            <tbody>{dayVals.map((d) => <tr key={d.day} className="border-t border-zinc-800"><td className="py-1.5">{d.day.slice(5)}</td><td>{short(d.code)}</td><td>{short(d.station)}</td><td className="text-right">{d.hf.toFixed(2)}</td></tr>)}</tbody>
          </table>
        </details>
      </section>

      <div className="grid gap-4 md:gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Who burns what */}
        <section className="card p-4 md:p-5">
          <h2 className="font-display text-xl font-bold">Who burns the tokens</h2>
          <p className="mb-4 text-xs text-zinc-400">
            Fresh tokens per worker, all time.{commanderShare ? <> The Commander (the main Claude Code chat) is <b className="text-zinc-200">{commanderShare}%</b>.</> : null}
          </p>
          <ul className="space-y-3.5">
            {v.who.slice(0, 12).map((w) => {
              const f = fresh(w);
              return (
                <li key={w.name} title={`${w.name}: ${n(f)} fresh tokens, ${n(w.cacheRead)} cache re-reads, ${n(w.calls)} calls`}>
                  <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <AgentIcon name={w.name} emoji="◆" size={22} />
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
          <p className="mt-4 text-[11px] text-zinc-500">Dollar figures are what the same tokens would cost on the Claude API. Claude Code is paid by your plan, so they show weight, not a bill. Removed crew members keep their history here.</p>
        </section>

        {/* Higgsfield ledger */}
        <section className="card p-4 md:p-5">
          <h2 className="font-display text-xl font-bold">Higgsfield ledger</h2>
          <p className="mb-3 text-xs text-zinc-400">Art and 3D credits, newest first.</p>
          <div className="mb-4 flex items-end gap-1" style={{ height: 48 }} aria-hidden>
            {dayVals.map((d) => (
              <div key={d.day} className="flex-1" title={`${d.day}: ${d.hf.toFixed(2)} credits`} style={{ height: `${Math.max(d.hf ? 8 : 3, (d.hf / maxHf) * 100)}%`, background: d.hf ? C_HF : "rgba(255,255,255,0.08)", borderRadius: "3px 3px 0 0" }} />
            ))}
          </div>
          <ul className="space-y-2 text-sm">
            {v.hf.slice(0, 6).map((h) => <HfRow key={h.id} at={h.at} note={h.note || h.who} credits={h.credits} />)}
            {!v.hf.length && <li className="text-zinc-500">No credits logged yet.</li>}
          </ul>
          {v.hf.length > 6 && (
            <details className="mt-1">
              <summary className="min-h-11 cursor-pointer select-none py-3 text-xs text-zinc-300">Show {v.hf.length - 6} older</summary>
              <ul className="space-y-2 text-sm">{v.hf.slice(6).map((h) => <HfRow key={h.id} at={h.at} note={h.note || h.who} credits={h.credits} />)}</ul>
            </details>
          )}
        </section>
      </div>

      {/* Crew review */}
      <section className="card p-4 md:p-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-bold">Crew review</h2>
          <span className="font-mono text-[11px] tracking-widest" style={{ color: mergeDone ? "#86efac" : "#fcd34d" }}>{mergeDone ? "● DONE · 10 → 6" : "PROPOSAL · WAITING FOR YOUR OK"}</span>
        </div>
        <p className="mb-4 text-xs text-zinc-400">Judged on what each one shipped, what it cost, and whether another seat already covers the job.</p>

        {/* Phone: one card per crew member */}
        <ul className="space-y-3 md:hidden">
          {CREW_REVIEW.map((r) => {
            const s = statsOf(r.name), b = burnOf(r.name), vd = VERDICT[r.verdict], gone = r.verdict !== "keep" && !s;
            return (
              <li key={r.name} className="border border-zinc-800 p-3" style={{ opacity: gone ? 0.75 : 1 }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2"><AgentIcon name={r.name} emoji={s?.emoji ?? "?"} size={30} /><b className="text-zinc-100">{r.name}</b></span>
                  <span className="whitespace-nowrap border px-2 py-0.5 font-mono text-[10px] tracking-widest" style={{ borderColor: vd.color, color: vd.color }}>{vd.mark} {gone ? (r.into ? `MERGED → ${r.into.toUpperCase()}` : "REMOVED") : `${vd.label.toUpperCase()}${r.into ? ` → ${r.into.toUpperCase()}` : ""}`}</span>
                </div>
                <p className="mt-2 text-sm text-zinc-200">{r.shipped}</p>
                <p className="mt-1 text-xs text-zinc-400">{r.why}</p>
                <div className="mt-2 flex gap-4 font-mono text-[11px] text-zinc-400">
                  <span>{b ? short(fresh(b)) : "—"} tokens</span>
                  {s && <span>{s._count.memories} memories</span>}
                  {s && <span>{s._count.skills} skills</span>}
                </div>
              </li>
            );
          })}
        </ul>

        {/* Desktop: table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left font-mono text-[10px] uppercase tracking-widest text-zinc-500">
                <th className="py-2 pr-3">Crew member</th><th className="pr-3">Verdict</th><th className="pr-3">Shipped</th><th className="pr-3 text-right">Fresh tokens</th><th className="pr-3 text-right">Memories</th><th className="pr-3 text-right">Skills / jobs OK&apos;d</th><th>Why</th>
              </tr>
            </thead>
            <tbody>
              {CREW_REVIEW.map((r) => {
                const s = statsOf(r.name), b = burnOf(r.name), vd = VERDICT[r.verdict], gone = r.verdict !== "keep" && !s;
                return (
                  <tr key={r.name} className="border-t border-zinc-800 align-top" style={{ opacity: gone ? 0.7 : 1 }}>
                    <td className="py-3 pr-3">
                      <span className="flex items-center gap-2"><AgentIcon name={r.name} emoji={s?.emoji ?? "?"} size={28} /><span><b className="text-zinc-100">{r.name}</b><span className="block font-mono text-[10px] text-zinc-500">{s ? `${modelLabel(s.model)} · ${s.effort}` : "removed"}</span></span></span>
                    </td>
                    <td className="pr-3 pt-3"><span className="whitespace-nowrap border px-2 py-0.5 font-mono text-[11px] tracking-widest" style={{ borderColor: vd.color, color: vd.color }}>{vd.mark} {gone ? (r.into ? `MERGED → ${r.into.toUpperCase()}` : "REMOVED") : `${vd.label.toUpperCase()}${r.into ? ` → ${r.into.toUpperCase()}` : ""}`}</span></td>
                    <td className="pr-3 pt-3 text-zinc-300">{r.shipped}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{b ? short(fresh(b)) : "—"}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{s?._count.memories ?? "—"}</td>
                    <td className="pr-3 pt-3 text-right font-mono tabular-nums text-zinc-300">{s ? `${s._count.skills} / ${s._count.reviews}` : "—"}</td>
                    <td className="pt-3 text-zinc-400">{r.why}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid gap-4 md:mt-5 md:grid-cols-2">
          <div className="border border-zinc-800 p-3 md:p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-widest text-zinc-400">{mergeDone ? "The crew now" : "Proposed crew"}: 6</div>
            <div className="flex flex-wrap gap-2">
              {[...keep, "Kura"].map((name) => (
                <span key={name} className="flex min-h-11 items-center gap-2 border border-zinc-700 px-2 text-sm"><AgentIcon name={name} emoji="◆" size={22} />{name}{statsOf(name)?.isBuilder ? <span className="font-mono text-[10px] text-teal-300">CHIEF</span> : null}</span>
              ))}
            </div>
            <p className="mt-3 text-xs text-zinc-400">Merged members handed their memories and skills to the one taking over. A backup of everyone is in the Archives.</p>
          </div>
          <div className="border border-zinc-800 p-3 md:p-4">
            <div className="mb-2 font-mono text-[11px] uppercase tracking-widest text-zinc-400">Station API prices per 1M tokens</div>
            <ul className="space-y-1.5 font-mono text-xs text-zinc-300">
              {Object.entries(PRICES).map(([id, p]) => (
                <li key={id} className="flex justify-between gap-2"><span>{p.label}</span><span className="text-zinc-500">${p.in} in · ${p.out} out</span></li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Kura's notes */}
      <section className="card p-4 md:p-5">
        <div className="mb-3 flex items-center gap-3">
          <AgentIcon name="Kura" emoji="🪙" size={32} />
          <h2 className="font-display text-xl font-bold">Kura&apos;s notes</h2>
          {kura && <span className="ml-auto font-mono text-[10px] uppercase tracking-widest text-zinc-500">{kura._count.memories} memories</span>}
        </div>
        <ol className="space-y-2.5 text-sm text-zinc-300">
          {KURA_NOTES.map((t, i) => (
            <li key={i} className="flex gap-3"><span className="font-mono text-teal-300">{String(i + 1).padStart(2, "0")}</span><span>{t}</span></li>
          ))}
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/treasury" className="btn-secondary min-h-11 px-4">Treasury (money)</Link>
          <Link href="/archives" className="btn-secondary min-h-11 px-4">Backups</Link>
        </div>
      </section>
    </div>
  );
}

function HfRow({ at, note, credits }: { at: Date; note: string; credits: number }) {
  return (
    <li className="flex items-start justify-between gap-3 border-b border-zinc-800/80 pb-2">
      <span className="min-w-0">
        <span className="block text-zinc-200">{note || "Higgsfield"}</span>
        <span className="font-mono text-[10px] text-zinc-500">{at.toISOString().slice(0, 16).replace("T", " ")}</span>
      </span>
      <span className="shrink-0 font-mono tabular-nums text-amber-200">−{credits.toFixed(2)}</span>
    </li>
  );
}
