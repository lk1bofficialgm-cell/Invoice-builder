import { prisma } from "@/lib/prisma";
import { STATUSES, type Status } from "./stations";

/** Set what an agent is doing and add a line to its live log. */
export async function setStatus(agentId: string, status: string, detail: string) {
  const s: Status = (STATUSES as string[]).includes(status) ? (status as Status) : "thinking";
  const text = detail.trim().slice(0, 500);
  await prisma.$transaction([
    prisma.agent.update({
      where: { id: agentId },
      data: { status: s, statusDetail: text, statusAt: new Date() },
    }),
    prisma.activity.create({ data: { agentId, status: s, text: text || s } }),
    // also shows in the agent's live thinking feed
    prisma.thought.create({ data: { agentId, kind: "status", text: text || s } }),
  ]);
  return s;
}
