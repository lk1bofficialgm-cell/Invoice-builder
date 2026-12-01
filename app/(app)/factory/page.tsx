import { prisma } from "@/lib/prisma";
import { businessStats, money } from "@/lib/brain/ops";
import { addBusiness, updateBusiness, deleteBusiness, addMoney } from "@/lib/ops-actions";
import { RoomHeader } from "@/components/room-header";
import { ConfirmButton } from "@/components/confirm-button";
import { AgentIcon, AgentTag } from "@/components/icons";

export const dynamic = "force-dynamic";

const VERDICT = { keep: "#4ade80", watch: "#ffb020", pivot: "#ff4d6d", new: "#3ff0ff" } as const;

export default async function FactoryPage() {
  const [biz, agents] = await Promise.all([
    businessStats(),
    prisma.agent.findMany({ where: { isBuilder: false }, orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <RoomHeader room="factory" />
      <p className="text-sm text-zinc-400">
        Each business gets its own factory line. Money it makes is split into the bank accounts of its crew.
        Only log real money. Nothing here is made up.
      </p>

      {biz.length === 0 && <div className="card p-6 text-center text-zinc-400">No businesses yet. Add the first one below, or ask an agent to start one.</div>}

      {biz.map((b) => (
        <section key={b.id} className="card space-y-4 p-5">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-display text-2xl font-bold">{b.name} <span className="eyebrow ml-2">{b.kind || "business"} · {b.status}</span></h2>
              {b.description && <p className="text-sm text-zinc-400">{b.description}</p>}
              {b.url && <a href={b.url} target="_blank" rel="noreferrer" className="text-sm accent-text underline">{b.url}</a>}
            </div>
            <span className="font-mono text-xs font-bold tracking-widest" style={{ color: VERDICT[b.verdict] }}>● {b.verdict.toUpperCase()}</span>
          </div>
          <div className="grid grid-cols-2 gap-3 font-mono text-sm sm:grid-cols-4">
            <div><div className="eyebrow text-[10px]">30d income</div><div className="text-emerald-300">{money(b.income30)}</div></div>
            <div><div className="eyebrow text-[10px]">30d costs</div><div className="text-rose-300">{money(b.costs30)}</div></div>
            <div><div className="eyebrow text-[10px]">30d profit</div><div>{money(b.profit30)}</div></div>
            <div><div className="eyebrow text-[10px]">All time</div><div>{money(b.total)}</div></div>
          </div>
          <p className="text-sm" style={{ color: VERDICT[b.verdict] }}>War Room: {b.why}</p>

          <form action={addMoney} className="flex flex-wrap items-end gap-2">
            <input type="hidden" name="businessId" value={b.id} />
            <select name="kind" className="input w-28"><option value="income">Income</option><option value="cost">Cost</option></select>
            <input name="amount" className="input w-28" placeholder="$0.00" inputMode="decimal" required />
            <input name="note" className="input min-w-0 flex-1" placeholder="What was it? e.g. 3 candle orders" />
            <button className="btn-primary">Log money</button>
          </form>

          <details>
            <summary className="cursor-pointer text-sm text-zinc-400">Crew & settings <span className="ml-1 inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 align-middle">{b.crew.length ? b.crew.map((c) => <AgentTag key={c.id} name={c.name} emoji={c.emoji} size={18} />) : "no crew yet"}</span></summary>
            <form action={updateBusiness.bind(null, b.id)} className="mt-3 space-y-3">
              <div className="flex flex-wrap gap-2">
                {agents.map((a) => (
                  <label key={a.id} className="pill cursor-pointer">
                    <input type="checkbox" name="crew" value={a.id} defaultChecked={b.crew.some((c) => c.id === a.id)} /> <AgentIcon name={a.name} emoji={a.emoji} size={16} /> {a.name}
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <select name="status" defaultValue={b.status} className="input w-36"><option>active</option><option>paused</option><option>stopped</option></select>
                <input name="url" defaultValue={b.url} className="input min-w-0 flex-1" placeholder="Link" />
                <button className="btn-secondary">Save</button>
              </div>
            </form>
            <div className="mt-3"><ConfirmButton action={deleteBusiness.bind(null, b.id)} message={`Delete ${b.name}? Its money records stay in the Treasury.`}>Delete business</ConfirmButton></div>
          </details>
        </section>
      ))}

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Start a business</h2>
        <form action={addBusiness} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <input name="name" className="input" placeholder="Name, e.g. Starlight Candles" required />
            <input name="kind" className="input" placeholder="Kind, e.g. Etsy shop" />
          </div>
          <input name="description" className="input" placeholder="What it sells, and to who" />
          <input name="url" className="input" placeholder="Link (optional)" />
          <div className="label">Crew (they share its money)</div>
          <div className="flex flex-wrap gap-2">
            {agents.map((a) => <label key={a.id} className="pill cursor-pointer"><input type="checkbox" name="crew" value={a.id} /> <AgentIcon name={a.name} emoji={a.emoji} size={16} /> {a.name}</label>)}
          </div>
          <button className="btn-primary">Add business</button>
        </form>
      </section>
    </div>
  );
}
