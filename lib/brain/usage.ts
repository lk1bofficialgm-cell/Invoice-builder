// The Token Vault's books: prices, recording, and the numbers Kura shows the owner.
import { prisma } from "@/lib/prisma";

/** Claude API list prices in US dollars per million tokens (input, output, cache read, cache write 5 min). Checked Dec 2026. */
export const PRICES: Record<string, { in: number; out: number; read: number; write: number; label: string }> = {
  "claude-fable-5-2": { in: 8, out: 40, read: 0.2, write: 10, label: "Fable 5.2" },
  "claude-opus-5-5": { in: 4, out: 20, read: 0.2, write: 5, label: "Opus 5.5" },
  "claude-sonnet-5-5": { in: 2, out: 10, read: 0.1, write: 2.5, label: "Sonnet 5.5" },
  "claude-haiku-5-5": { in: 0.1, out: 0.5, read: 0.01, write: 0.125, label: "Haiku 5.5" },
};
export const modelLabel = (m: string) => PRICES[m]?.label ?? (m || "unknown");

export type Tokens = { inputTokens: number; outputTokens: number; cacheRead: number; cacheWrite: number };

/** What a batch of tokens costs at list price. Unknown models are priced like Opus so nothing is hidden. */
export function usdFor(model: string, t: Tokens) {
  const p = PRICES[model] ?? PRICES["claude-opus-5-5"];
  return (t.inputTokens * p.in + t.outputTokens * p.out + t.cacheRead * p.read + t.cacheWrite * p.write) / 1e6;
}
/** Tokens that cost real money (everything except cheap cache re-reads). */
export const fresh = (t: Tokens) => t.inputTokens + t.outputTokens + t.cacheWrite;
export const total = (t: Tokens) => t.inputTokens + t.outputTokens + t.cacheRead + t.cacheWrite;

type ApiUsage = { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | null | undefined;

/** Called after every station Claude API call. Never throws: tracking must not break a run. */
export async function recordApiUsage(who: string, model: string, u: ApiUsage, note = "") {
  if (!u) return;
  try {
    const t = { inputTokens: u.input_tokens ?? 0, outputTokens: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 };
    await prisma.usageEvent.create({ data: { source: "station", who, model, ...t, usd: usdFor(model, t), note: note.slice(0, 200) } });
    await prisma.appSettings.updateMany({ where: { apiStatus: { not: "" } }, data: { apiStatus: "", apiStatusAt: new Date() } });
  } catch { /* tracking is best effort */ }
}

/** Remember the last problem the station's API key hit (no credit, bad key, rate limit). */
export async function recordApiProblem(message: string) {
  try {
    const short = /credit balance/i.test(message) ? "Out of API credit" : /api key|authentication/i.test(message) ? "API key missing or invalid" : /rate/i.test(message) ? "Rate limited" : message.slice(0, 120);
    await prisma.appSettings.upsert({ where: { id: "app" }, update: { apiStatus: short, apiStatusAt: new Date() }, create: { id: "app", apiStatus: short, apiStatusAt: new Date() } });
  } catch { /* best effort */ }
}

export type UsageIn = Partial<Tokens> & { key?: string; at?: string; source: string; who?: string; model?: string; calls?: number; credits?: number; note?: string };

/** Add usage from outside (Claude Code sessions, Higgsfield). A row whose key is already stored replaces it, so a sync can re-send a growing hour. */
export async function logUsage(rows: UsageIn[]) {
  let added = 0, skipped = 0;
  for (const r of rows.slice(0, 2000)) {
    const t = { inputTokens: Math.max(0, Math.round(r.inputTokens ?? 0)), outputTokens: Math.max(0, Math.round(r.outputTokens ?? 0)), cacheRead: Math.max(0, Math.round(r.cacheRead ?? 0)), cacheWrite: Math.max(0, Math.round(r.cacheWrite ?? 0)) };
    const data = {
      source: String(r.source || "claude-code").slice(0, 20), who: String(r.who ?? "").slice(0, 60), model: String(r.model ?? "").slice(0, 60),
      ...t, calls: Math.max(1, Math.round(r.calls ?? 1)), credits: Number(r.credits ?? 0) || 0, note: String(r.note ?? "").slice(0, 300),
      usd: r.source === "higgsfield" ? 0 : usdFor(String(r.model ?? ""), t), at: r.at ? new Date(r.at) : new Date(),
    };
    if (r.key) {
      const key = String(r.key).slice(0, 190);
      const hit = await prisma.usageEvent.findUnique({ where: { key }, select: { id: true, inputTokens: true, outputTokens: true, cacheRead: true, cacheWrite: true, credits: true } });
      if (hit) {
        const same = hit.inputTokens === data.inputTokens && hit.outputTokens === data.outputTokens && hit.cacheRead === data.cacheRead && hit.cacheWrite === data.cacheWrite && hit.credits === data.credits;
        if (!same) await prisma.usageEvent.update({ where: { key }, data });
        skipped++;
        continue;
      }
      await prisma.usageEvent.create({ data: { ...data, key } });
    } else await prisma.usageEvent.create({ data });
    added++;
  }
  return { added, skipped };
}

const DAY = 86_400_000;
const zero = () => ({ inputTokens: 0, outputTokens: 0, cacheRead: 0, cacheWrite: 0, calls: 0, usd: 0, credits: 0 });
type Sum = ReturnType<typeof zero>;
const add = (a: Sum, e: Sum) => { a.inputTokens += e.inputTokens; a.outputTokens += e.outputTokens; a.cacheRead += e.cacheRead; a.cacheWrite += e.cacheWrite; a.calls += e.calls; a.usd += e.usd; a.credits += e.credits; return a; };

/** Everything the Token Vault page shows, in one read. */
export async function vaultReport(days = 14) {
  const since = new Date(Date.now() - days * DAY);
  const [events, all, settings, agents] = await Promise.all([
    prisma.usageEvent.findMany({ where: { at: { gte: since } }, orderBy: { at: "asc" } }),
    prisma.usageEvent.groupBy({ by: ["source"], _sum: { inputTokens: true, outputTokens: true, cacheRead: true, cacheWrite: true, usd: true, credits: true, calls: true } }),
    prisma.appSettings.findUnique({ where: { id: "app" } }),
    prisma.agent.findMany({ select: { id: true, name: true, emoji: true, role: true, model: true, effort: true } }),
  ]);
  const now = Date.now();
  const byDay = new Map<string, Record<string, Sum>>();
  const byWho = new Map<string, Sum & { models: Set<string>; last: number }>();
  const last24 = zero(), last7 = zero();
  for (const e of events) {
    if (e.source === "limit") continue;
    const d = e.at.toISOString().slice(0, 10);
    const row = byDay.get(d) ?? {};
    row[e.source] = add(row[e.source] ?? zero(), e);
    byDay.set(d, row);
    if (e.source !== "higgsfield") {
      const w = byWho.get(e.who) ?? Object.assign(zero(), { models: new Set<string>(), last: 0 });
      add(w, e); w.models.add(e.model); w.last = Math.max(w.last, e.at.getTime());
      byWho.set(e.who, w);
    }
    if (now - e.at.getTime() < DAY) add(last24, e);
    if (now - e.at.getTime() < 7 * DAY) add(last7, e);
  }
  const dayList: { day: string; src: Record<string, Sum> }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now - i * DAY).toISOString().slice(0, 10);
    dayList.push({ day: d, src: byDay.get(d) ?? {} });
  }
  const totals = Object.fromEntries(all.map((g) => [g.source, {
    inputTokens: g._sum.inputTokens ?? 0, outputTokens: g._sum.outputTokens ?? 0, cacheRead: g._sum.cacheRead ?? 0, cacheWrite: g._sum.cacheWrite ?? 0,
    usd: g._sum.usd ?? 0, credits: g._sum.credits ?? 0, calls: g._sum.calls ?? 0,
  }]));
  const hf = await prisma.usageEvent.findMany({ where: { source: "higgsfield" }, orderBy: { at: "desc" }, take: 30 });
  // Live: the last hour, the rolling 5-hour window (the size of Claude Code's usage limit) and the newest record
  const hour = zero(), window5 = zero();
  for (const e of events) {
    if (e.source === "higgsfield" || e.source === "limit") continue;
    const age = now - e.at.getTime();
    if (age < 3_600_000) add(hour, e);
    if (age < 5 * 3_600_000) add(window5, e);
  }
  const [newest, limits] = await Promise.all([
    prisma.usageEvent.findFirst({ where: { source: { in: ["claude-code", "station"] } }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true } }),
    prisma.usageEvent.findMany({ where: { source: "limit" }, orderBy: { at: "desc" }, take: 8 }),
  ]);
  return {
    days: dayList, last24, last7, totals, settings, agents,
    who: [...byWho.entries()].map(([name, s]) => ({ name, ...s, models: [...s.models] })).sort((a, b) => fresh(b) - fresh(a)),
    hf, hour, window5, limits, syncedAt: newest?.updatedAt ?? null,
  };
}
