import { prisma } from "@/lib/prisma";
import { MemoryList } from "@/components/memory-list";

export default async function BrainPage() {
  const memories = await prisma.memory.findMany({ where: { agentId: null }, orderBy: { createdAt: "desc" } });
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-8">
      <header>
        <div className="eyebrow mb-1">Memory</div>
        <h1 className="font-display text-2xl font-bold md:text-3xl">Shared brain</h1>
        <p className="text-sm text-zinc-400">Things every agent knows: who you are, your goals, your style, your rules.</p>
      </header>
      <div className="card p-6">
        <MemoryList agentId={null} memories={memories} />
      </div>
    </div>
  );
}
