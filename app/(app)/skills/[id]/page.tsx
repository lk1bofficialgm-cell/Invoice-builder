import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { skillFiles } from "@/lib/skills";
import { updateSkill, setSkillStatus, deleteSkill } from "@/lib/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { CopyBox } from "@/components/copy-box";
import { AgentTag } from "@/components/icons";

export default async function SkillPage({ params }: { params: { id: string } }) {
  const k = await prisma.skill.findUnique({ where: { id: params.id }, include: { agent: true } });
  if (!k) notFound();
  const files = skillFiles(k);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header className="space-y-1">
        <Link href="/skills" className="text-xs text-zinc-500 hover:text-zinc-300">← Skills</Link>
        <div className="eyebrow mb-1">Workshop · Skill</div>
        <h1 className="break-all font-mono text-xl font-bold normal-case tracking-normal md:text-2xl">/{k.name}</h1>
        <p className="text-sm text-zinc-400">
          v{k.version} · {k.status === "approved" ? "✅ approved" : "📝 draft"}{k.agent && <> · written by <AgentTag name={k.agent.name} emoji={k.agent.emoji} size={18} /></>}
        </p>
      </header>

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Put it in Claude</h2>
        {k.status !== "approved" ? (
          <p className="text-sm text-orange-300">Approve it first (here or in the Review Bay).</p>
        ) : (
          <>
            <p className="text-sm text-zinc-400">Claude Code — say this in Claude Code:</p>
            <CopyBox text={`Use the brain tools to install the "${k.name}" skill.`} />
            <p className="text-sm text-zinc-400">claude.ai — download, then upload in Settings → Capabilities → Skills:</p>
            <a href={`/api/skills/${k.id}`} className="btn-secondary">⬇️ Download {k.name}.zip</a>
          </>
        )}
        <div className="flex flex-wrap gap-2 pt-2">
          {k.status === "approved" ? (
            <form action={setSkillStatus.bind(null, k.id, "draft")}><button className="btn-secondary">Move back to draft</button></form>
          ) : (
            <form action={setSkillStatus.bind(null, k.id, "approved")}><button className="btn-primary">✅ Approve</button></form>
          )}
          <ConfirmButton action={deleteSkill.bind(null, k.id)} message={`Delete the ${k.name} skill?`}>Delete</ConfirmButton>
        </div>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Edit</h2>
        <form action={updateSkill.bind(null, k.id)} className="space-y-3">
          <div>
            <label className="label">Description (when Claude should use it)</label>
            <textarea name="description" rows={2} className="input" defaultValue={k.description} />
          </div>
          <div>
            <label className="label">Instructions (SKILL.md body)</label>
            <textarea name="instructions" rows={14} className="input font-mono text-xs" defaultValue={k.instructions} />
          </div>
          <button className="btn-secondary">Save as new version</button>
        </form>
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="font-semibold">Files</h2>
        {Object.entries(files).map(([p, t]) => (
          <div key={p}>
            <div className="mb-1 font-mono text-xs text-zinc-500">{k.name}/{p}</div>
            <pre className="max-h-96 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200">{t}</pre>
          </div>
        ))}
      </section>
    </div>
  );
}
