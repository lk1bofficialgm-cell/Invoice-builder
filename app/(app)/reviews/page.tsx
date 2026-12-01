import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { decide } from "@/lib/actions";
import { FilePreview } from "@/components/file-preview";
import { skillMd } from "@/lib/skills";
import { AgentTag } from "@/components/icons";

export default async function ReviewsPage() {
  const [pending, done] = await Promise.all([
    prisma.review.findMany({ where: { status: "pending" }, include: { agent: true, project: true, skill: true }, orderBy: { createdAt: "asc" } }),
    prisma.review.findMany({ where: { status: { not: "pending" } }, include: { agent: true }, orderBy: { decidedAt: "desc" }, take: 20 }),
  ]);

  // Load the files each pending review points at.
  const filesFor = await Promise.all(
    pending.map((r) =>
      r.projectId && r.filePaths.length
        ? prisma.projectFile.findMany({ where: { projectId: r.projectId, path: { in: r.filePaths } } })
        : Promise.resolve([]),
    ),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header>
        <div className="eyebrow mb-1">Operations</div>
        <h1 className="font-display text-4xl font-bold md:text-5xl">Review Bay</h1>
        <p className="text-sm text-zinc-400">
          Approve work, or send it back with what to fix. Your reason is saved as a lesson, so the agent learns and redoes it.
        </p>
      </header>

      {pending.length === 0 && <div className="card p-8 text-center text-zinc-400">Nothing waiting. Nice.</div>}

      {pending.map((r, i) => (
        <section key={r.id} className="card space-y-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-2xl">{r.title}</h2>
              <p className="text-xs text-zinc-500">
                <AgentTag name={r.agent.name} emoji={r.agent.emoji} size={18} />
                {r.project && (<> · <Link href={`/projects/${r.project.id}`} className="underline">📁 {r.project.name}</Link></>)}
                {" · "}{r.createdAt.toLocaleString()}
              </p>
            </div>
            <span className="pill border-orange-500/40 text-orange-300">waiting</span>
          </div>
          {r.summary && <p className="whitespace-pre-wrap text-sm text-zinc-300">{r.summary}</p>}
          {r.skill && (
            <div className="space-y-1">
              <div className="text-xs text-zinc-500">
                🧩 {r.skill.name}/SKILL.md · <Link href={`/skills/${r.skill.id}`} className="underline">open / edit</Link>
              </div>
              <pre className="max-h-72 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-200">{skillMd(r.skill)}</pre>
            </div>
          )}
          {filesFor[i].map((f) => (
            <div key={f.id} className="space-y-1">
              <div className="text-xs text-zinc-500">{f.path}</div>
              <FilePreview file={f} compact />
            </div>
          ))}
          <form className="space-y-2">
            <textarea name="feedback" rows={2} className="input" placeholder="What's good, or what to change… (needed if you send it back)" />
            <div className="flex flex-wrap gap-2">
              <button formAction={decide.bind(null, r.id, true)} className="btn-primary">✅ Approve</button>
              <button formAction={decide.bind(null, r.id, false)} className="btn-danger">↩️ Not good — redo</button>
            </div>
          </form>
        </section>
      ))}

      {done.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg uppercase tracking-wider text-zinc-400">Recently decided</h2>
          <ul className="card divide-y divide-zinc-800">
            {done.map((r) => (
              <li key={r.id} className="flex items-start gap-3 p-3 text-sm">
                <span>{r.status === "approved" ? "✅" : "↩️"}</span>
                <div className="min-w-0">
                  <div className="font-medium">{r.title} <span className="text-zinc-500">· <AgentTag name={r.agent.name} emoji={r.agent.emoji} size={16} /></span></div>
                  {r.feedback && <div className="text-zinc-400">“{r.feedback}”</div>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
