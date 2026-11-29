import { prisma } from "@/lib/prisma";
import { setStatus } from "./presence";

export async function submitReview(opts: {
  agentId: string;
  projectId?: string | null;
  skillId?: string | null;
  title: string;
  summary: string;
  filePaths: string[];
}) {
  const r = await prisma.review.create({
    data: {
      agentId: opts.agentId,
      projectId: opts.projectId ?? null,
      skillId: opts.skillId ?? null,
      title: opts.title.slice(0, 200),
      summary: opts.summary,
      filePaths: opts.filePaths,
    },
  });
  await setStatus(opts.agentId, "waiting", `Handed in "${r.title}" for review`);
  return r;
}

/** Approve or send back. A "not good" reason is saved as a lesson so the agent learns. */
export async function decideReview(id: string, approve: boolean, feedback: string) {
  const r = await prisma.review.update({
    where: { id },
    data: { status: approve ? "approved" : "rejected", feedback: feedback.trim(), decidedAt: new Date() },
    include: { agent: true },
  });
  if (approve && r.skillId) {
    await prisma.skill.update({ where: { id: r.skillId }, data: { status: "approved" } });
  }
  if (!approve && feedback.trim()) {
    await prisma.memory.create({
      data: {
        agentId: r.agentId,
        kind: "lesson",
        source: "review",
        content: `Owner sent back "${r.title}": ${feedback.trim()}`,
      },
    });
  }
  if (approve && feedback.trim()) {
    await prisma.memory.create({
      data: {
        agentId: r.agentId,
        kind: "preference",
        source: "review",
        content: `Owner approved "${r.title}" and said: ${feedback.trim()}`,
      },
    });
  }
  await setStatus(
    r.agentId,
    approve ? "idle" : "thinking",
    approve ? `"${r.title}" approved ✅` : `"${r.title}" sent back — redoing it`,
  );
  return r;
}
