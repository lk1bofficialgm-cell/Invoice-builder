import { revalidatePath } from "next/cache";
import { getLearning, repairLearning } from "@/lib/brain/learning";
import { LevelCard, CheckRow } from "@/components/level-card";

export const dynamic = "force-dynamic";

async function repair() {
  "use server";
  await repairLearning();
  revalidatePath("/", "layout");
}

export default async function LearningPage() {
  const { agents, system } = await getLearning();
  const problems = agents.filter((a) => a.health === "bad").length + system.filter((c) => c.state === "bad").length;
  const looks = agents.filter((a) => a.health === "warn").length + system.filter((c) => c.state === "warn").length;
  const sorted = [...agents].sort((a, b) => ({ bad: 0, warn: 1, ok: 2 })[a.health] - ({ bad: 0, warn: 1, ok: 2 })[b.health] || b.xp - a.xp);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <div>
        <div className="eyebrow mb-1">Crew · Progress</div>
        <h1 className="font-display text-2xl font-bold md:text-3xl">Learning <span className="accent-text">Levels</span></h1>
        <p className="text-sm text-zinc-400">
          Agents only earn XP by learning: lessons they save, work you approve, and skills you approve. A lesson from sent-back work only pays out once its next job gets approved, so failing again earns nothing.
          Working without learning earns nothing.
        </p>
      </div>

      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-lg font-bold"
            style={{ color: problems ? "#ff4d6d" : looks ? "#ffb020" : "#4ade80" }}>
            {problems ? `${problems} problem${problems > 1 ? "s" : ""} to fix` : looks ? `${looks} thing${looks > 1 ? "s" : ""} to look at` : "All systems learning"}
          </span>
          <span className="eyebrow">System check</span>
          <form action={repair} className="ml-auto">
            <button className="btn-secondary px-3 py-1.5">Repair</button>
          </form>
        </div>
        <ul className="mt-2 divide-y divide-zinc-800/70">{system.map((c) => <CheckRow key={c.id} c={c} />)}</ul>
        <p className="mt-2 text-xs text-zinc-500">Repair saves any lost feedback as lessons and updates levels. It never deletes anything.</p>
      </section>

      {sorted.map((l) => <LevelCard key={l.agentId} l={l} link />)}
    </div>
  );
}
