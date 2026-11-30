// The Archives: one stream of everything the station has ever saved.

import { prisma } from "@/lib/prisma";

export type ArchiveItem = { id: string; kind: string; who: string; text: string; at: string };

/** Newest first, everything older than `before`, optionally matching `q`. */
export async function archivePage(opts: { before?: Date; q?: string; take?: number }) {
  const take = opts.take ?? 40;
  const before = opts.before ?? new Date(Date.now() + 1000);
  const q = opts.q?.trim();
  const has = q ? { contains: q, mode: "insensitive" as const } : undefined;
  const at = { lt: before };
  const [mem, th, act, rev, pl, msg] = await Promise.all([
    prisma.memory.findMany({ where: { createdAt: at, ...(has ? { content: has } : {}) }, include: { agent: true }, orderBy: { createdAt: "desc" }, take }),
    prisma.thought.findMany({ where: { createdAt: at, kind: { not: "status" }, ...(has ? { text: has } : {}) }, include: { agent: true }, orderBy: { createdAt: "desc" }, take }),
    prisma.activity.findMany({ where: { createdAt: at, ...(has ? { text: has } : {}) }, include: { agent: true }, orderBy: { createdAt: "desc" }, take }),
    prisma.review.findMany({ where: { createdAt: at, ...(has ? { OR: [{ title: has }, { feedback: has }, { summary: has }] } : {}) }, include: { agent: true }, orderBy: { createdAt: "desc" }, take }),
    prisma.plan.findMany({ where: { createdAt: at, ...(has ? { OR: [{ title: has }, { note: has }] } : {}) }, include: { agent: true }, orderBy: { createdAt: "desc" }, take }),
    prisma.inboxMessage.findMany({ where: { receivedAt: at, ...(has ? { OR: [{ body: has }, { subject: has }, { draft: has }] } : {}) }, orderBy: { receivedAt: "desc" }, take }),
  ]);
  const items: ArchiveItem[] = [
    ...mem.map((m) => ({ id: m.id, kind: m.kind === "lesson" ? "lesson" : "memory", who: m.agent ? `${m.agent.emoji} ${m.agent.name}` : "◎ Shared brain", text: m.content, at: m.createdAt.toISOString() })),
    ...th.map((t) => ({ id: t.id, kind: t.kind === "reply" ? "said" : "thought", who: `${t.agent.emoji} ${t.agent.name}`, text: t.text, at: t.createdAt.toISOString() })),
    ...act.map((t) => ({ id: t.id, kind: "activity", who: `${t.agent.emoji} ${t.agent.name}`, text: t.text, at: t.createdAt.toISOString() })),
    ...rev.map((r) => ({ id: r.id, kind: "review", who: `${r.agent.emoji} ${r.agent.name}`, text: `${r.title} — ${r.status}${r.feedback ? `: ${r.feedback}` : ""}`, at: r.createdAt.toISOString() })),
    ...pl.map((p) => ({ id: p.id, kind: "idea", who: p.agent ? `${p.agent.emoji} ${p.agent.name}` : "You", text: `[${p.verdict}] ${p.title}${p.note ? ` — ${p.note}` : ""}`, at: p.createdAt.toISOString() })),
    ...msg.map((m) => ({ id: m.id, kind: "message", who: m.sender || m.channel, text: `${m.subject ? m.subject + ": " : ""}${m.body}`, at: m.receivedAt.toISOString() })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, take);
  return { items, next: items.length === take ? items[items.length - 1].at : null };
}
