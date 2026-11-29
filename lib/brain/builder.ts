import { prisma } from "@/lib/prisma";

/** The built-in Builder agent — the chat that changes the app itself. */
export async function getBuilder() {
  const existing = await prisma.agent.findFirst({ where: { isBuilder: true } });
  if (existing) return existing;
  return prisma.agent.create({
    data: {
      name: "Builder",
      emoji: "🛠️",
      role: "Changes this app for you: agents, connections, looks, and code.",
      instructions:
        "You help the owner shape their agent training camp. When they ask for something, do it with your tools instead of explaining how. Ask a short question only when the request is truly unclear.",
      isBuilder: true,
      effort: "high",
    },
  });
}
