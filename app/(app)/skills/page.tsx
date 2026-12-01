import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { AgentTag } from "@/components/icons";

export default async function SkillsPage() {
  const skills = await prisma.skill.findMany({ include: { agent: true }, orderBy: { updatedAt: "desc" } });
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header>
        <div className="eyebrow mb-1">Workshop</div>
        <h1 className="font-display text-4xl font-bold md:text-5xl">Skills</h1>
        <p className="text-sm text-zinc-400">
          Skills your agents wrote from what they learned. You approve them in the Review Bay. Then they go into Claude:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-400">
          <li><b className="text-zinc-200">Claude Code:</b> tell Claude Code “install my brain skills” — it writes them into <code>~/.claude/skills</code>.</li>
          <li><b className="text-zinc-200">claude.ai:</b> download the .zip and upload it in claude.ai → Settings → Capabilities → Skills.</li>
        </ul>
      </header>
      {skills.length === 0 ? (
        <div className="card p-8 text-center text-zinc-400">
          No skills yet. When an agent figures out a repeatable way to do something, it will write one.
        </div>
      ) : (
        <ul className="space-y-2">
          {skills.map((k) => (
            <li key={k.id}>
              <Link href={`/skills/${k.id}`} className="card block p-4 transition hover:border-[var(--accent)]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold">/{k.name}</span>
                  <span className={`pill ${k.status === "approved" ? "border-green-700 text-green-300" : "border-orange-700 text-orange-300"}`}>
                    {k.status === "approved" ? "approved" : "draft · needs review"}
                  </span>
                  <span className="text-xs text-zinc-500">v{k.version}{k.agent && <> · by <AgentTag name={k.agent.name} emoji={k.agent.emoji} size={16} /></>}</span>
                </div>
                <p className="mt-1 text-sm text-zinc-400">{k.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
