import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { treasury, balances, money } from "@/lib/brain/ops";
import { addMoney, deleteEntry } from "@/lib/ops-actions";
import { RoomHeader, Stat } from "@/components/room-header";
import { ConfirmButton } from "@/components/confirm-button";
import { AgentTag } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function TreasuryPage() {
  const [t, bal, agents, biz] = await Promise.all([
    treasury(),
    balances(),
    prisma.agent.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.business.findMany({ orderBy: { name: "asc" } }),
  ]);
  const tone = (c: number) => (c > 0 ? "good" : c < 0 ? "bad" : undefined);
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <RoomHeader room="treasury" />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="This month in" value={money(t.month.income)} tone="good" />
        <Stat label="This month out" value={money(t.month.costs)} tone={t.month.costs ? "bad" : undefined} />
        <Stat label="This month profit" value={money(t.month.profit)} tone={tone(t.month.profit)} />
        <Stat label="All-time profit" value={money(t.profit)} tone={tone(t.profit)} />
      </div>

      <section className="card p-5">
        <h2 className="mb-1 font-display font-bold">Agent bank accounts</h2>
        <p className="mb-3 text-sm text-zinc-400">Business money is split into the accounts of its crew the moment it is logged.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {agents.map((a) => {
            const b = bal.get(a.id) ?? 0;
            return (
              <Link key={a.id} href={`/agents/${a.id}#bank`} className="flex items-center justify-between border border-zinc-800 bg-zinc-950/50 px-3 py-2 hover:border-[var(--accent)]">
                <AgentTag name={a.name} emoji={a.emoji} size={22} />
                <span className="font-mono" style={{ color: b > 0 ? "#4ade80" : b < 0 ? "#ff4d6d" : "#8983b8" }}>{money(b)}</span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-1 font-display font-bold">Running costs</h2>
        <p className="mb-3 text-sm text-zinc-400">
          Monthly costs like subscriptions: {money(t.monthlyRun)} a month.
        </p>
        <ul className="mb-3 divide-y divide-zinc-800/70 text-sm">
          {t.subscriptions.map((e) => (
            <li key={e.id} className="flex items-center gap-3 py-1.5">
              <span className="flex-1">{e.note || e.category}</span>
              <span className="font-mono text-rose-300">{money(e.amountCents)}/mo</span>
              <ConfirmButton action={deleteEntry.bind(null, e.id)} message="Remove this monthly cost?" className="text-xs text-zinc-500 hover:text-red-400">✕</ConfirmButton>
            </li>
          ))}
          {t.subscriptions.length === 0 && <li className="py-1.5 text-zinc-500">None yet. Add your Claude plan here so profit is real.</li>}
        </ul>
        <form action={addMoney} className="flex flex-wrap gap-2">
          <input type="hidden" name="kind" value="monthly" />
          <input name="note" className="input min-w-0 flex-1" placeholder="e.g. Claude plan" required />
          <input name="amount" className="input w-28" placeholder="$/month" inputMode="decimal" required />
          <button className="btn-secondary">Add monthly cost</button>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Log money</h2>
        <form action={addMoney} className="grid gap-2 sm:grid-cols-6">
          <select name="kind" className="input sm:col-span-1"><option value="income">Income</option><option value="cost">Cost</option></select>
          <input name="amount" className="input sm:col-span-1" placeholder="$0.00" inputMode="decimal" required />
          <select name="businessId" className="input sm:col-span-2"><option value="">No business (station)</option>{biz.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          <select name="agentId" className="input sm:col-span-2"><option value="">Split across the crew</option>{agents.map((a) => <option key={a.id} value={a.id}>Pay only {a.name}</option>)}</select>
          <input name="note" className="input sm:col-span-4" placeholder="What was it?" />
          <input name="date" type="date" className="input sm:col-span-1" />
          <button className="btn-primary sm:col-span-1">Log</button>
        </form>
      </section>

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Ledger</h2>
        {t.recent.filter((e) => !e.monthly).length === 0 ? <p className="text-sm text-zinc-500">No money logged yet.</p> : (
          <ul className="divide-y divide-zinc-800/70 text-sm">
            {t.recent.filter((e) => !e.monthly).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-x-3 py-1.5">
                <span className="w-24 font-mono text-xs text-zinc-500">{e.at.toISOString().slice(0, 10)}</span>
                <span className="min-w-0 flex-1 truncate">{e.business ? `${e.business.name} · ` : ""}{e.note || e.category}</span>
                <span className="font-mono" style={{ color: e.amountCents > 0 ? "#4ade80" : "#ff8fa3" }}>{money(e.amountCents)}</span>
                <ConfirmButton action={deleteEntry.bind(null, e.id)} message="Delete this entry? Its bank payouts are removed too." className="text-xs text-zinc-500 hover:text-red-400">✕</ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
