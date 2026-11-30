// The Engine Lab: roadmap and speed tests for Embervale's next-gen (WebGPU) engine.

import { prisma } from "@/lib/prisma";

const STATUSES = ["todo", "doing", "done", "blocked"];

export async function engineBoard() {
  const [tasks, bench] = await Promise.all([
    prisma.engineTask.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.engineBench.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  const t = tasks.map((x) => `[${x.status}] ${x.title} (owner: ${x.owner || "nobody"}) id:${x.id}${x.notes ? `\n    notes: ${x.notes.slice(-400)}` : ""}`);
  const b = bench.map((x) => `${x.createdAt.toISOString().slice(0, 16)} ${x.renderer}/${x.device}: ${x.fps} fps, ${x.drawCalls} draws, ${x.triangles} tris ${x.note}`);
  return `ROADMAP\n${t.join("\n") || "(empty)"}\n\nSPEED TESTS\n${b.join("\n") || "(none yet)"}`;
}

export async function engineTask(a: Record<string, any>) {
  const data: Record<string, unknown> = {};
  for (const k of ["title", "detail", "owner"]) if (a[k] !== undefined) data[k] = String(a[k]).slice(0, 2000);
  if (a.status !== undefined) { if (!STATUSES.includes(a.status)) throw new Error("status must be todo, doing, done or blocked"); data.status = a.status; }
  if (a.order !== undefined) data.order = Math.round(Number(a.order) || 0);
  if (a.id) {
    const cur = await prisma.engineTask.findUniqueOrThrow({ where: { id: String(a.id) } });
    if (a.notes) data.notes = `${cur.notes ? cur.notes + "\n" : ""}${new Date().toISOString().slice(0, 10)}: ${String(a.notes).slice(0, 1000)}`.slice(-6000);
    const t = await prisma.engineTask.update({ where: { id: cur.id }, data });
    return `Updated "${t.title}" (${t.status}).`;
  }
  if (!data.title) throw new Error("A new task needs a title");
  const t = await prisma.engineTask.create({ data: { ...(data as { title: string }), notes: a.notes ? String(a.notes) : "" } });
  return `Added "${t.title}" (id ${t.id}).`;
}

export async function engineBench(a: Record<string, any>) {
  const r = await prisma.engineBench.create({
    data: {
      renderer: String(a.renderer).slice(0, 20), device: String(a.device ?? "").slice(0, 20), fps: Number(a.fps) || 0,
      drawCalls: Math.round(Number(a.draw_calls) || 0), triangles: Math.round(Number(a.triangles) || 0),
      note: String(a.note ?? "").slice(0, 300), by: String(a.by ?? "").slice(0, 40),
    },
  });
  return `Recorded ${r.renderer}: ${r.fps} fps.`;
}
