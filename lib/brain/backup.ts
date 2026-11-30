// Agent backups: a full copy of an agent's settings and memories.
// Taken automatically (daily and before autopilot) and on demand; any copy can be restored.

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const KEEP = 30; // copies kept per agent

type SnapData = {
  settings: { name: string; emoji: string; role: string; instructions: string; model: string; effort: string };
  memories: { content: string; kind: string; source: string }[];
};

export async function snapshotAgent(agentId: string, reason: string) {
  const a = await prisma.agent.findUniqueOrThrow({ where: { id: agentId }, include: { memories: { orderBy: { createdAt: "asc" } } } });
  const data: SnapData = {
    settings: { name: a.name, emoji: a.emoji, role: a.role, instructions: a.instructions, model: a.model, effort: a.effort },
    memories: a.memories.map((m) => ({ content: m.content, kind: m.kind, source: m.source })),
  };
  const s = await prisma.agentSnapshot.create({ data: { agentId, agentName: a.name, reason, data: data as unknown as Prisma.InputJsonValue, memories: a.memories.length } });
  const old = await prisma.agentSnapshot.findMany({ where: { agentId }, orderBy: { createdAt: "desc" }, skip: KEEP, select: { id: true } });
  if (old.length) await prisma.agentSnapshot.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return s;
}

export async function snapshotAll(reason: string) {
  const agents = await prisma.agent.findMany({ select: { id: true } });
  for (const a of agents) await snapshotAgent(a.id, reason);
  return agents.length;
}

/** Put an agent back exactly as it was in a copy (a copy of how it is now is saved first, so a restore can be undone). */
export async function restoreSnapshot(snapshotId: string) {
  const s = await prisma.agentSnapshot.findUniqueOrThrow({ where: { id: snapshotId } });
  const d = s.data as unknown as SnapData;
  const alive = await prisma.agent.findUnique({ where: { id: s.agentId }, select: { id: true } });
  if (!alive) {
    // The agent was deleted: bring it back from the copy (as a new agent, same name if free)
    const taken = await prisma.agent.findUnique({ where: { name: d.settings.name } });
    const a = await prisma.agent.create({ data: { ...d.settings, name: taken ? `${d.settings.name} (restored)` : d.settings.name } });
    await prisma.memory.createMany({ data: d.memories.map((m) => ({ ...m, agentId: a.id })) });
    await prisma.agentSnapshot.updateMany({ where: { agentId: s.agentId }, data: { agentId: a.id } });
    return { agent: a.name, memories: d.memories.length, from: s.createdAt, recreated: true };
  }
  await snapshotAgent(s.agentId, `before restoring the copy from ${s.createdAt.toISOString().slice(0, 16).replace("T", " ")}`);
  const { name: _keepName, ...settings } = d.settings; // keep the current name (names are unique)
  await prisma.$transaction([
    prisma.agent.update({ where: { id: s.agentId }, data: settings }),
    prisma.memory.deleteMany({ where: { agentId: s.agentId } }),
    prisma.memory.createMany({ data: d.memories.map((m) => ({ ...m, agentId: s.agentId })) }),
  ]);
  return { agent: s.agentName, memories: d.memories.length, from: s.createdAt, recreated: false };
}
