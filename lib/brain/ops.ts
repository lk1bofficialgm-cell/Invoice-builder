// Station operations: businesses, money (with agent bank accounts), the
// comms inbox, the publishing schedule, the war room, and thoughts.

import { prisma } from "@/lib/prisma";

const DAY = 86400000;

export const money = (cents: number) =>
  `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Parse "$12.50", "12.5", "-40" into cents. */
export function toCents(v: unknown): number {
  const n = Number(String(v ?? "").replace(/[$,\s]/g, ""));
  if (!Number.isFinite(n)) throw new Error(`Not an amount: ${v}`);
  return Math.round(n * 100);
}

// ---------- thoughts ----------
export async function think(agentId: string, text: string, kind = "thought") {
  const t = text.trim();
  if (!t) return;
  await prisma.thought.create({ data: { agentId, kind, text: t.slice(0, 4000) } });
}

// ---------- businesses ----------
export async function businessByName(name: string) {
  const b = await prisma.business.findFirst({ where: { name: { equals: name.trim(), mode: "insensitive" } } });
  if (!b) throw new Error(`No business named "${name}". Use list_businesses.`);
  return b;
}

// ---------- money ----------
/**
 * Log money in (positive) or out (negative). It is paid into agent bank
 * accounts right away: to one agent if given, otherwise split evenly across
 * the business crew. Money with no business and no agent is station money.
 */
export async function logMoney(opts: {
  amountCents: number;
  businessId?: string | null;
  agentId?: string | null;
  category?: string;
  note?: string;
  monthly?: boolean;
  at?: Date;
}) {
  if (!opts.amountCents) throw new Error("Amount can't be zero.");
  const entry = await prisma.ledgerEntry.create({
    data: {
      amountCents: opts.amountCents,
      businessId: opts.businessId ?? null,
      agentId: opts.agentId ?? null,
      category: opts.category ?? (opts.amountCents > 0 ? "sales" : "cost"),
      note: opts.note ?? "",
      monthly: !!opts.monthly,
      at: opts.at ?? new Date(),
    },
    include: { business: { include: { crew: true } } },
  });
  // Monthly costs are station overhead: they show in the Treasury, not on bank statements.
  if (entry.monthly) return { entry, paid: [] as { agentId: string; cents: number }[] };
  const who = entry.agentId ? [entry.agentId] : entry.business?.crew.map((c) => c.id) ?? [];
  const paid = splitCents(entry.amountCents, who.length).map((cents, i) => ({ agentId: who[i], cents }));
  const label = `${entry.amountCents > 0 ? "Earned" : "Cost"}${entry.business ? ` · ${entry.business.name}` : ""}${entry.note ? ` · ${entry.note}` : ""}`;
  if (paid.length) {
    await prisma.bankTxn.createMany({
      data: paid.map((p) => ({ agentId: p.agentId, entryId: entry.id, amountCents: p.cents, note: label + (who.length > 1 ? ` (1/${who.length} share)` : ""), at: entry.at })),
    });
  }
  return { entry, paid };
}

/** Split cents into n parts that add up exactly. */
function splitCents(total: number, n: number) {
  if (n <= 0) return [];
  const base = Math.trunc(total / n);
  const rest = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < Math.abs(rest) ? Math.sign(rest) : 0));
}

export async function bankFor(agentId: string, take = 30) {
  const [sum, earned, txns] = await Promise.all([
    prisma.bankTxn.aggregate({ where: { agentId }, _sum: { amountCents: true } }),
    prisma.bankTxn.aggregate({ where: { agentId, amountCents: { gt: 0 } }, _sum: { amountCents: true } }),
    prisma.bankTxn.findMany({ where: { agentId }, orderBy: { at: "desc" }, take }),
  ]);
  return { balance: sum._sum.amountCents ?? 0, earned: earned._sum.amountCents ?? 0, txns };
}

export async function balances() {
  const rows = await prisma.bankTxn.groupBy({ by: ["agentId"], _sum: { amountCents: true } });
  return new Map(rows.map((r) => [r.agentId, r._sum.amountCents ?? 0]));
}

/** Months a monthly cost has been running (inclusive) up to now. */
function monthsActive(from: Date, to = new Date()) {
  return Math.max(0, (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() + 1);
}

export async function treasury() {
  const entries = await prisma.ledgerEntry.findMany({ include: { business: true }, orderBy: { at: "desc" } });
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  let income = 0, costs = 0, monthIncome = 0, monthCosts = 0, monthlyRun = 0;
  for (const e of entries) {
    if (e.monthly) {
      const m = monthsActive(e.at);
      costs += Math.min(0, e.amountCents) * m;
      income += Math.max(0, e.amountCents) * m;
      if (e.amountCents < 0) { monthCosts += e.amountCents; monthlyRun += e.amountCents; }
      continue;
    }
    if (e.amountCents > 0) income += e.amountCents; else costs += e.amountCents;
    if (e.at >= monthStart) { if (e.amountCents > 0) monthIncome += e.amountCents; else monthCosts += e.amountCents; }
  }
  return {
    income, costs, profit: income + costs,
    month: { income: monthIncome, costs: monthCosts, profit: monthIncome + monthCosts },
    monthlyRun, // recurring costs per month (negative)
    recent: entries.slice(0, 50),
    subscriptions: entries.filter((e) => e.monthly),
  };
}

// ---------- businesses with numbers + war room verdicts ----------
export type BizStat = {
  id: string; name: string; kind: string; status: string; url: string; description: string;
  crew: { id: string; name: string; emoji: string }[];
  income30: number; costs30: number; profit30: number; prevProfit30: number; total: number;
  verdict: "keep" | "watch" | "pivot" | "new";
  why: string;
};

export async function businessStats(): Promise<BizStat[]> {
  const [biz, entries] = await Promise.all([
    prisma.business.findMany({ orderBy: { createdAt: "asc" }, include: { crew: { select: { id: true, name: true, emoji: true } } } }),
    prisma.ledgerEntry.findMany({ where: { businessId: { not: null } } }),
  ]);
  const now = Date.now();
  return biz.map((b) => {
    const es = entries.filter((e) => e.businessId === b.id);
    const sum = (from: number, to: number, f: (c: number) => boolean) =>
      es.filter((e) => now - e.at.getTime() >= from && now - e.at.getTime() < to && f(e.amountCents)).reduce((s, e) => s + e.amountCents, 0);
    const income30 = sum(0, 30 * DAY, (c) => c > 0);
    const costs30 = sum(0, 30 * DAY, (c) => c < 0);
    const prevProfit30 = sum(30 * DAY, 60 * DAY, () => true);
    const profit30 = income30 + costs30;
    const total = es.reduce((s, e) => s + e.amountCents, 0);
    const ageDays = (now - b.createdAt.getTime()) / DAY;
    let verdict: BizStat["verdict"], why: string;
    if (ageDays < 14 && es.length < 3) { verdict = "new"; why = "Too new to judge. Give it two weeks."; }
    else if (profit30 > 0 && profit30 >= prevProfit30) { verdict = "keep"; why = `Making money and growing (${money(profit30)} in 30 days). Don't mess with it.`; }
    else if (profit30 > 0) { verdict = "watch"; why = `Still profitable (${money(profit30)}) but down from ${money(prevProfit30)} the month before.`; }
    else if (income30 > 0) { verdict = "watch"; why = `Selling (${money(income30)}) but costs eat it all (${money(costs30)}).`; }
    else { verdict = "pivot"; why = costs30 < 0 ? `No sales in 30 days and still spending ${money(-costs30)}. Time to pivot.` : "No sales in 30 days. Pivot or pause it."; }
    if (b.status !== "active") { verdict = b.status === "stopped" ? "pivot" : "watch"; why = `Marked ${b.status}.`; }
    return {
      id: b.id, name: b.name, kind: b.kind, status: b.status, url: b.url, description: b.description,
      crew: b.crew, income30, costs30, profit30, prevProfit30, total, verdict, why,
    };
  });
}

// ---------- station report (for the Station Chief) ----------
export async function stationReport() {
  const now = Date.now();
  const [agents, pending, inboxNew, inboxDrafted, posts, plans, biz, t] = await Promise.all([
    prisma.agent.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.review.count({ where: { status: "pending" } }),
    prisma.inboxMessage.count({ where: { status: "new" } }),
    prisma.inboxMessage.count({ where: { status: "drafted" } }),
    prisma.post.findMany({ where: { status: { not: "posted" } }, orderBy: { scheduledAt: "asc" } }),
    prisma.plan.findMany({ where: { status: "open" }, orderBy: { createdAt: "desc" }, take: 10 }),
    businessStats(),
    treasury(),
  ]);
  const idle = agents.filter((a) => !a.isBuilder && (a.status === "idle" || now - a.statusAt.getTime() > 15 * 60000));
  const overdue = posts.filter((p) => p.scheduledAt && p.scheduledAt.getTime() < now);
  return { agents, idle, pending, inboxNew, inboxDrafted, posts, overdue, plans, biz, treasury: t };
}
