import { prisma } from "@/lib/prisma";
import { businessStats, money } from "@/lib/brain/ops";
import { addPlanAction, setPlanStatus } from "@/lib/ops-actions";
import { RoomHeader } from "@/components/room-header";
import { AgentTag, OwnerIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const COLS = [
  { id: "keep", label: "Keep", color: "#4ade80", help: "Working. Don't touch it." },
  { id: "watch", label: "Watch", color: "#ffb020", help: "Slipping. Keep an eye on it." },
  { id: "pivot", label: "Pivot", color: "#ff4d6d", help: "Not working. Stop or change it." },
  { id: "start", label: "Start", color: "#3ff0ff", help: "New ideas to try next." },
] as const;

export default async function WarRoomPage() {
  const [biz, plans, all] = await Promise.all([
    businessStats(),
    prisma.plan.findMany({ where: { status: "open" }, include: { agent: true, business: true }, orderBy: { createdAt: "desc" } }),
    prisma.business.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 md:p-8">
      <RoomHeader room="war" />

      <section className="card p-5">
        <h2 className="mb-1 font-display font-bold">Live verdicts</h2>
        <p className="mb-3 text-sm text-zinc-400">Worked out from real money in the last 30 days compared to the 30 before.</p>
        {biz.length === 0 ? <p className="text-sm text-zinc-500">No businesses yet, so nothing to judge.</p> : (
          <ul className="divide-y divide-zinc-800/70">
            {biz.map((b) => {
              const c = b.verdict === "new" ? "#3ff0ff" : COLS.find((x) => x.id === b.verdict)!.color;
              return (
                <li key={b.id} className="flex flex-wrap items-baseline gap-x-3 py-2 text-sm">
                  <span className="w-16 font-mono text-[11px] font-bold tracking-widest" style={{ color: c }}>{b.verdict.toUpperCase()}</span>
                  <span className="font-semibold">{b.name}</span>
                  <span className="font-mono text-zinc-400">{money(b.profit30)} / 30d</span>
                  <span className="w-full pl-[76px] text-zinc-400 sm:w-auto sm:flex-1 sm:pl-0">{b.why}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className="grid gap-4 md:grid-cols-4">
        {COLS.map((col) => (
          <section key={col.id} className="card p-4">
            <div className="font-display text-xl font-bold uppercase tracking-widest" style={{ color: col.color }}>{col.label}</div>
            <p className="mb-3 text-xs text-zinc-500">{col.help}</p>
            <div className="space-y-2">
              {plans.filter((p) => p.verdict === col.id).map((p) => (
                <div key={p.id} className="border-l-2 bg-zinc-950/50 p-2.5 text-sm" style={{ borderColor: col.color }}>
                  <div className="font-semibold">{p.title}</div>
                  {p.note && <p className="text-zinc-400">{p.note}</p>}
                  <div className="mt-1 text-xs text-zinc-500">{p.agent ? <AgentTag name={p.agent.name} emoji={p.agent.emoji} size={16} /> : <span className="inline-flex items-center gap-1.5 align-middle"><OwnerIcon size={16} />You</span>}{p.business ? ` · ${p.business.name}` : ""}</div>
                  <div className="mt-1 flex gap-3 text-xs">
                    <form action={setPlanStatus.bind(null, p.id, "done")}><button className="text-emerald-400 hover:underline">done</button></form>
                    <form action={setPlanStatus.bind(null, p.id, "dropped")}><button className="text-zinc-500 hover:underline">drop</button></form>
                  </div>
                </div>
              ))}
              {plans.filter((p) => p.verdict === col.id).length === 0 && <p className="text-xs text-zinc-600">Empty</p>}
            </div>
          </section>
        ))}
      </div>

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Make a call</h2>
        <form action={addPlanAction} className="grid gap-2 sm:grid-cols-6">
          <select name="verdict" className="input sm:col-span-1">{COLS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
          <input name="title" className="input sm:col-span-3" placeholder="e.g. Stop the supplement ads" required />
          <select name="businessId" className="input sm:col-span-2"><option value="">No business</option>{all.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <input name="note" className="input sm:col-span-5" placeholder="Why (numbers help)" />
          <button className="btn-primary sm:col-span-1">Add</button>
        </form>
      </section>
    </div>
  );
}
