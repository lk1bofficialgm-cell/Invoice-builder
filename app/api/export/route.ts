import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { toBubbles, bubbleText } from "@/lib/brain/display";

export const dynamic = "force-dynamic";

// Your side of the training data, one JSON object per line:
// your messages, your corrections, your review decisions, and memories you wrote.
// Claude's replies are left out on purpose — check Anthropic's terms before
// training a model on them.
export async function GET() {
  if (!(await getServerSession(authOptions))) return new Response("Unauthorized", { status: 401 });
  const [convos, reviews, memories] = await Promise.all([
    prisma.conversation.findMany({ include: { agent: true } }),
    prisma.review.findMany({ where: { status: { not: "pending" } }, include: { agent: true } }),
    prisma.memory.findMany({ where: { source: { in: ["user", "review"] } }, include: { agent: true } }),
  ]);
  const lines: unknown[] = [];
  for (const c of convos) {
    for (const b of toBubbles(c.messages)) {
      if (b.role === "user") lines.push({ type: "owner_message", agent: c.agent.name, text: bubbleText(b), at: c.updatedAt });
    }
  }
  for (const r of reviews) {
    lines.push({ type: "review", agent: r.agent.name, title: r.title, decision: r.status, feedback: r.feedback, at: r.decidedAt });
  }
  for (const m of memories) {
    lines.push({ type: "teaching", agent: m.agent?.name ?? "shared", kind: m.kind, text: m.content, at: m.createdAt });
  }
  return new Response(lines.map((l) => JSON.stringify(l)).join("\n") + "\n", {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Content-Disposition": `attachment; filename="brain-training-data.jsonl"`,
    },
  });
}
