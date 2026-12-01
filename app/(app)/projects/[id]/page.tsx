import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { uploadFiles, deleteFile, deleteProject } from "@/lib/actions";
import { FilePreview } from "@/components/file-preview";
import { ConfirmButton } from "@/components/confirm-button";
import { AgentTag } from "@/components/icons";

export default async function ProjectPage({ params, searchParams }: { params: { id: string }; searchParams: { f?: string } }) {
  const project = await prisma.project.findUnique({
    where: { id: params.id },
    include: { files: { orderBy: { path: "asc" }, include: { agent: true } } },
  });
  if (!project) notFound();
  const open = project.files.find((f) => f.id === searchParams.f) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/projects" className="text-xs text-zinc-500 hover:text-zinc-300">← Projects</Link>
          <h1 className="font-display text-4xl font-bold md:text-5xl">{project.name}</h1>
          {project.description && <p className="text-sm text-zinc-400">{project.description}</p>}
        </div>
        <ConfirmButton action={deleteProject.bind(null, project.id)} message={`Delete ${project.name} and all its files?`}>Delete project</ConfirmButton>
      </header>

      <form action={uploadFiles.bind(null, project.id)} className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-center">
        <input type="file" name="files" multiple className="text-sm text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:px-3 file:py-2 file:text-zinc-200" />
        <input name="folder" className="input sm:w-48" placeholder="Folder (optional)" />
        <button className="btn-primary shrink-0">Upload</button>
      </form>

      <div className="grid gap-4 md:grid-cols-[18rem_1fr]">
        <ul className="card max-h-[36rem] divide-y divide-zinc-800 overflow-y-auto">
          {project.files.length === 0 && <li className="p-4 text-sm text-zinc-500">Empty folder.</li>}
          {project.files.map((f) => (
            <li key={f.id}>
              <Link href={`?f=${f.id}`} className={`block px-3 py-2 text-sm hover:bg-zinc-800 ${open?.id === f.id ? "bg-zinc-800" : ""}`}>
                <div className="truncate font-mono text-xs">{f.path}</div>
                <div className="text-[11px] text-zinc-500">v{f.version} · {Math.max(1, Math.round(f.size / 1024))} KB{f.agent && <> · <AgentTag name={f.agent.name} emoji={f.agent.emoji} size={14} /></>}</div>
              </Link>
            </li>
          ))}
        </ul>
        <div className="card min-w-0 p-4">
          {open ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-sm">{open.path}</div>
                <div className="flex gap-2">
                  <a href={`/api/files/${open.id}?download`} className="btn-secondary px-3 py-1.5">Download</a>
                  <form action={deleteFile.bind(null, open.id, project.id)}>
                    <button className="btn-danger px-3 py-1.5">Delete</button>
                  </form>
                </div>
              </div>
              <FilePreview file={open} />
            </div>
          ) : (
            <p className="text-sm text-zinc-500">Pick a file to preview it.</p>
          )}
        </div>
      </div>
    </div>
  );
}
