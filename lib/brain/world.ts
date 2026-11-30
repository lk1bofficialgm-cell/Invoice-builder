import { prisma } from "@/lib/prisma";
import { STALE_MS } from "./stations";

export type WorldAgent = {
  id: string;
  name: string;
  emoji: string;
  role: string;
  status: string;
  detail: string;
  at: string;
  isBuilder: boolean;
  /** How many memories the agent has (shown on its screen in the station) */
  memories: number;
  /** Its last few actions, newest first */
  log: string[];
  /** Level earned from learning (see lib/brain/learning.ts) */
  level: number;
};
export type WorldEvent = { id: string; agentId: string; name: string; emoji: string; status: string; text: string; at: string };
export type World = { agents: WorldAgent[]; events: WorldEvent[]; pendingReviews: number };

export async function getWorld(): Promise<World> {
  const [agents, events, pendingReviews] = await Promise.all([
    prisma.agent.findMany({ orderBy: { createdAt: "asc" }, include: { _count: { select: { memories: true } } } }),
    prisma.activity.findMany({ orderBy: { createdAt: "desc" }, take: 120, include: { agent: true } }),
    prisma.review.count({ where: { status: "pending" } }),
  ]);
  const now = Date.now();
  return {
    agents: agents.map((a) => {
      // Busy agents that stop reporting drift back to the dock (waiting stays put).
      const stale = a.status !== "waiting" && a.status !== "idle" && now - a.statusAt.getTime() > STALE_MS;
      return {
        id: a.id,
        name: a.name,
        emoji: a.emoji,
        role: a.role,
        status: stale ? "idle" : a.status,
        detail: stale ? "Standing by" : a.statusDetail,
        at: a.statusAt.toISOString(),
        isBuilder: a.isBuilder,
        memories: a._count.memories,
        level: a.level,
        log: events.filter((e) => e.agentId === a.id).slice(0, 3).map((e) => e.text),
      };
    }),
    events: events.slice(0, 40).map((e) => ({
      id: e.id,
      agentId: e.agentId,
      name: e.agent.name,
      emoji: e.agent.emoji,
      status: e.status,
      text: e.text,
      at: e.createdAt.toISOString(),
    })),
    pendingReviews,
  };
}
