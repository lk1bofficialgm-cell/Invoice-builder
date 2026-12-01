import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { EngineLab3D } from "@/components/engine-lab-3d";
import { AgentIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const GAME = "https://lk1bofficialgm-cell.github.io/rpg-game/";
const COLS = [
  { key: "doing", label: "Building now", color: "#3ff0ff" },
  { key: "todo", label: "Next up", color: "#c9b8ff" },
  { key: "blocked", label: "Blocked", color: "#ff4d6d" },
  { key: "done", label: "Done", color: "#4ade80" },
] as const;
const ENGINE_CREW = ["Daichi", "Tetsu", "Hikari", "Hayate"];

export default async function EngineLabPage() {
  const [tasks, bench, crew] = await Promise.all([
    prisma.engineTask.findMany({ orderBy: [{ order: "asc" }, { createdAt: "asc" }] }),
    prisma.engineBench.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
    prisma.agent.findMany({ where: { name: { in: ENGINE_CREW } }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, emoji: true, status: true, statusDetail: true } }),
  ]);
  const done = tasks.filter((t) => t.status === "done").length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const best = (r: string) => bench.filter((b) => b.renderer === r).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
  const gl = best("webgl"), gpu = best("webgpu");
  const maxFps = Math.max(60, ...bench.map((b) => b.fps));

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <div>
        <div className="eyebrow mb-1">Station · Lab</div>
        <h1 className="font-display text-4xl font-bold md:text-5xl">Engine <span className="accent-text">Lab</span></h1>
        <p className="text-sm text-zinc-400">The crew is moving Embervale to a next-gen graphics engine (WebGPU): real-time shadows, better light, more monsters on screen. The old engine stays as a backup on devices that can&apos;t run the new one.</p>
      </div>

      <EngineLab3D
        pct={pct}
        tasks={tasks.map((t) => ({ title: t.title, status: t.status, owner: t.owner }))}
        bench={bench.map((b) => ({ renderer: b.renderer, device: b.device, fps: b.fps, drawCalls: b.drawCalls }))}
        crew={crew.map((a) => ({ name: a.name, status: a.status, statusDetail: a.statusDetail }))}
      />

      <section className="card p-5">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display font-bold">Progress</h2>
          <span className="font-mono text-sm text-zinc-300">{done} of {tasks.length} steps done · {pct}%</span>
        </div>
        <div className="h-3 w-full bg-zinc-900" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-3" style={{ width: `${pct}%`, background: "linear-gradient(90deg, var(--accent), #3ff0ff)" }} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href={`${GAME}?gpu=webgpu`} target="_blank" rel="noreferrer" className="btn-primary min-h-11 px-4">Play on the new engine</a>
          <a href={GAME} target="_blank" rel="noreferrer" className="btn-secondary min-h-11 px-4">Play on the old engine</a>
          <Link href="/model-bay" className="btn-secondary min-h-11 px-4">Watch Hikari model live ✦</Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLS.map((c) => {
          const list = tasks.filter((t) => t.status === c.key);
          return (
            <div key={c.key} className="card p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-mono text-[11px] tracking-widest" style={{ color: c.color }}>● {c.label.toUpperCase()}</h3>
                <span className="font-mono text-xs text-zinc-500">{list.length}</span>
              </div>
              {list.length === 0 && <p className="text-sm text-zinc-600">Nothing here.</p>}
              <ul className="space-y-3">
                {list.map((t) => (
                  <li key={t.id} className="border-l-2 pl-3" style={{ borderColor: c.color }}>
                    <p className="text-sm font-semibold text-zinc-100">{t.title}</p>
                    {t.detail && <p className="text-xs text-zinc-400">{t.detail}</p>}
                    <p className="mt-1 font-mono text-[10px] text-zinc-500">{t.owner || "unassigned"}</p>
                    {t.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-300">{t.notes.split("\n").slice(-2).join("\n")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <div className="grid gap-4 md:grid-cols-[1fr_18rem]">
        <section className="card p-5">
          <h2 className="mb-1 font-display font-bold">Speed tests</h2>
          <p className="mb-4 text-sm text-zinc-400">Frames per second in the same scene. Higher is smoother.</p>
          <div className="mb-4 grid grid-cols-2 gap-3">
            {[{ l: "Old engine (WebGL)", b: gl, c: "#8983b8" }, { l: "New engine (WebGPU)", b: gpu, c: "#3ff0ff" }].map((x) => (
              <div key={x.l} className="bg-zinc-900/60 p-3">
                <div className="text-xs text-zinc-400">{x.l}</div>
                <div className="font-display text-3xl font-bold leading-tight" style={{ color: x.c }}>{x.b && x.b.fps > 0 ? `${Math.round(x.b.fps)} fps` : "—"}</div>
                <div className="font-mono text-[10px] text-zinc-500">{x.b ? `${x.b.drawCalls} draws · ${x.b.device}${x.b.fps > 0 ? "" : " · no speed yet"}` : "no test yet"}</div>
              </div>
            ))}
          </div>
          <ul className="space-y-1.5">
            {bench.map((b) => (
              <li key={b.id} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-2 text-xs">
                <span className="font-mono text-zinc-400">{b.renderer}/{b.device || "?"}</span>
                <span className="h-2 bg-zinc-900"><span className="block h-2" style={{ width: `${Math.min(100, (b.fps / maxFps) * 100)}%`, background: b.renderer === "webgpu" ? "#3ff0ff" : "#8983b8" }} /></span>
                <span className="text-right font-mono text-zinc-300" title={b.note}>{b.fps > 0 ? Math.round(b.fps) : "—"}</span>
              </li>
            ))}
            {bench.length === 0 && <li className="text-sm text-zinc-600">No speed tests yet.</li>}
          </ul>
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-display font-bold">Engine crew</h2>
          <ul className="space-y-2">
            {crew.map((a) => (
              <li key={a.id}>
                <Link href={`/agents/${a.id}/chat`} className="flex min-h-11 items-center gap-2 text-sm hover:text-white">
                  <AgentIcon name={a.name} emoji={a.emoji} size={32} />
                  <span className="min-w-0"><b>{a.name}</b><span className="block truncate text-[11px]" style={{ color: a.status !== "idle" ? "#4ade80" : "#8983b8" }}>{a.status !== "idle" ? a.statusDetail || a.status : "idle"}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
