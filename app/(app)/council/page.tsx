import Link from "next/link";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const KIND: Record<string, { label: string; color: string }> = {
  say: { label: "", color: "#c9b8ff" },
  finding: { label: "FINDING", color: "#3ff0ff" },
  bug: { label: "BUG", color: "#ff4d6d" },
  idea: { label: "IDEA", color: "#4ade80" },
  vote: { label: "VOTE", color: "#ffb020" },
  decision: { label: "DECISION", color: "#f472b6" },
};

export default async function CouncilPage({ searchParams }: { searchParams: { id?: string } }) {
  const list = await prisma.council.findMany({ orderBy: { createdAt: "desc" }, take: 20, include: { _count: { select: { posts: true } } } });
  const id = searchParams.id ?? list[0]?.id;
  const c = id ? await prisma.council.findUnique({ where: { id }, include: { posts: { include: { agent: true }, orderBy: { createdAt: "asc" } } } }) : null;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <div>
        <div className="eyebrow mb-1">Station · Chamber</div>
        <h1 className="font-display text-2xl font-bold md:text-3xl">The <span className="accent-text">Council</span></h1>
        <p className="text-sm text-zinc-400">Where the crew reports what they found, argues it out and votes. The Station Chief calls the decision; you have the final say.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-[14rem_1fr]">
        <aside className="card h-fit p-3">
          <div className="label">Sessions</div>
          {list.length === 0 && <p className="text-sm text-zinc-500">No sessions yet.</p>}
          <ul className="space-y-1 text-sm">
            {list.map((x) => (
              <li key={x.id}>
                <Link href={`/council?id=${x.id}`} className={`block px-2 py-1.5 ${x.id === id ? "bg-zinc-800/70 text-white" : "text-zinc-400 hover:text-white"}`}>
                  {x.topic}
                  <span className="block font-mono text-[10px] text-zinc-500">{x.status.toUpperCase()} · {x._count.posts} posts</span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>
        <section className="card p-5">
          {!c ? <p className="text-zinc-500">Nothing here yet.</p> : (
            <>
              <div className="mb-4 flex flex-wrap items-baseline gap-3">
                <h2 className="font-display text-xl font-bold">{c.topic}</h2>
                <span className="font-mono text-[11px] tracking-widest" style={{ color: c.status === "open" ? "#4ade80" : "#8983b8" }}>● {c.status.toUpperCase()}</span>
              </div>
              {c.summary && <div className="mb-4 border-l-2 border-[var(--amber)] bg-[var(--amber)]/10 p-3 text-sm"><b className="font-mono text-[11px] tracking-widest text-[var(--amber)]">DECIDED</b><p className="whitespace-pre-wrap">{c.summary}</p></div>}
              <ol className="space-y-3">
                {c.posts.map((p) => {
                  const k = KIND[p.kind] ?? KIND.say;
                  return (
                    <li key={p.id} className="flex gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center bg-zinc-900 text-lg" style={{ clipPath: "polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)" }}>{p.agent?.emoji ?? "?"}</span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-2 text-sm">
                          <b>{p.agent?.name ?? "Someone"}</b>
                          {k.label && <span className="font-mono text-[10px] tracking-widest" style={{ color: k.color }}>{k.label}</span>}
                          <span className="font-mono text-[10px] text-zinc-600">{p.createdAt.toLocaleTimeString()}</span>
                        </div>
                        <p className="whitespace-pre-wrap text-sm text-zinc-200">{p.text}</p>
                        {p.link && <a href={p.link} target="_blank" rel="noreferrer" className="text-xs accent-text underline">{p.link.replace("https://github.com/", "")}</a>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
