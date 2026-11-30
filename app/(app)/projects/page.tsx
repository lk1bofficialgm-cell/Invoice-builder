import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { createProject } from "@/lib/actions";

export default async function ProjectsPage() {
  const projects = await prisma.project.findMany({
    include: { _count: { select: { files: true, reviews: true } } },
    orderBy: { updatedAt: "desc" },
  });
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header>
        <div className="eyebrow mb-1">Workshop</div>
        <h1 className="font-display text-2xl font-bold md:text-3xl">Projects</h1>
        <p className="text-sm text-zinc-400">Folders where you and your agents keep files — games, code, images, docs.</p>
      </header>
      <form action={createProject} className="card flex flex-col gap-2 p-4 sm:flex-row">
        <input name="name" className="input" placeholder="Project name" required />
        <input name="description" className="input" placeholder="What is it? (optional)" />
        <button className="btn-primary shrink-0">Create</button>
      </form>
      {projects.length === 0 ? (
        <div className="card p-8 text-center text-zinc-400">No projects yet. Agents also create them when they save files.</div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {projects.map((p) => (
            <Link key={p.id} href={`/projects/${p.id}`} className="card block p-4 transition hover:border-[var(--accent)]">
              <div className="font-semibold">📁 {p.name}</div>
              {p.description && <p className="truncate text-sm text-zinc-400">{p.description}</p>}
              <p className="mt-2 text-xs text-zinc-500">{p._count.files} files · {p._count.reviews} reviews · updated {p.updatedAt.toLocaleDateString()}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
