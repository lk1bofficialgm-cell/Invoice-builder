import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { AgentForm } from "@/components/agent-form";
import { MemoryList } from "@/components/memory-list";
import { ConfirmButton } from "@/components/confirm-button";
import { updateAgent, deleteAgent, setLinks, backupAgent, restoreAgent } from "@/lib/actions";
import { getLearning } from "@/lib/brain/learning";
import { LevelCard } from "@/components/level-card";
import { ThoughtFeed } from "@/components/thought-feed";
import { bankFor, money } from "@/lib/brain/ops";
import { AgentIcon } from "@/components/icons";

export default async function TrainAgentPage({ params }: { params: { id: string } }) {
  const agent = await prisma.agent.findUnique({
    where: { id: params.id },
    include: { memories: { orderBy: { createdAt: "desc" } }, connections: true, teammates: true, skills: { orderBy: { name: "asc" } } },
  });
  if (!agent) notFound();
  const [connections, others] = await Promise.all([
    prisma.connection.findMany({ orderBy: { name: "asc" } }),
    prisma.agent.findMany({ where: { id: { not: agent.id } }, orderBy: { name: "asc" } }),
  ]);
  const [learningAll, bank, backups] = await Promise.all([
    getLearning(), bankFor(agent.id, 25),
    prisma.agentSnapshot.findMany({ where: { agentId: agent.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, reason: true, memories: true, createdAt: true } }),
  ]);
  const learning = learningAll.agents.find((l) => l.agentId === agent.id);
  const hasConn = new Set(agent.connections.map((c) => c.id));
  const hasMate = new Set(agent.teammates.map((t) => t.id));

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="eyebrow mb-1">Crew · Training</div>
          <h1 className="flex items-center gap-3 font-display text-4xl font-bold md:text-5xl"><AgentIcon name={agent.name} emoji={agent.emoji} size={56} className="h-11 w-11 md:h-14 md:w-14" /><span className="min-w-0 break-words">{agent.name}</span></h1>
          <p className="text-sm text-zinc-400">Changes apply to new chats.</p>
        </div>
        <Link href={`/agents/${agent.id}/chat`} className="btn-primary">Open chat</Link>
      </div>

      <ThoughtFeed agentId={agent.id} name={agent.name} />

      {learning && <LevelCard l={learning} />}

      <section className="card p-5" id="backups">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold">Backups</h2>
            <p className="text-sm text-zinc-400">A full copy of {agent.name} (settings and every memory) is saved every day and before each autopilot run. Restore any copy if something goes wrong. Restoring saves a copy first, so it can be undone too.</p>
          </div>
          <form action={backupAgent.bind(null, agent.id)}><button className="btn-secondary min-h-11 px-4">Back up now</button></form>
        </div>
        {backups.length === 0 ? <p className="text-sm text-zinc-500">No backups yet. The first one is made tonight, or tap Back up now.</p> : (
          <ul className="divide-y divide-zinc-800 text-sm">
            {backups.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><span className="font-mono text-xs text-zinc-400">{b.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC</span> · {b.reason || "backup"} · {b.memories} memories</span>
                <ConfirmButton action={restoreAgent.bind(null, b.id, agent.id)} message={`Put ${agent.name} back the way they were at ${b.createdAt.toISOString().slice(0, 16).replace("T", " ")} UTC? (A copy of now is saved first.)`} className="btn-secondary min-h-11 px-3">Restore</ConfirmButton>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-5" id="bank">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="eyebrow">Bank account</div>
            <div className="font-display text-4xl font-bold leading-tight" style={{ color: bank.balance > 0 ? "#4ade80" : bank.balance < 0 ? "#ff4d6d" : "#fff" }}>{money(bank.balance)}</div>
          </div>
          <div className="text-right font-mono text-xs text-zinc-400">Earned all time<br /><span className="text-sm text-emerald-300">{money(bank.earned)}</span></div>
        </div>
        <p className="mt-1 text-sm text-zinc-400">Its share of what its businesses make, minus its share of their costs. Set its businesses in the <Link href="/factory" className="accent-text underline">Factory</Link>.</p>
        {bank.txns.length > 0 && (
          <ul className="mt-3 divide-y divide-zinc-800/70 text-sm">
            {bank.txns.map((t) => (
              <li key={t.id} className="flex gap-3 py-1.5">
                <span className="w-24 font-mono text-xs text-zinc-500">{t.at.toISOString().slice(0, 10)}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-300">{t.note}</span>
                <span className="font-mono" style={{ color: t.amountCents > 0 ? "#4ade80" : "#ff8fa3" }}>{money(t.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-1 font-semibold">🧠 Memories ({agent.memories.length})</h2>
        <p className="mb-4 text-sm text-zinc-400">
          What {agent.name} knows. It also saves its own memories while chatting, and “Reflect” in a chat turns the chat into lessons.
        </p>
        <MemoryList agentId={agent.id} memories={agent.memories} />
      </section>

      <section className="card p-6">
        <h2 className="mb-1 font-semibold">🧩 Skills it wrote ({agent.skills.length})</h2>
        {agent.skills.length === 0 ? (
          <p className="text-sm text-zinc-500">None yet. When {agent.name} learns a repeatable process, it writes a skill for you to approve.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-2">
            {agent.skills.map((k) => (
              <Link key={k.id} href={`/skills/${k.id}`} className="pill hover:border-[var(--accent)]">
                {k.status === "approved" ? "✅" : "📝"} /{k.name}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="card p-6">
        <h2 className="mb-4 font-semibold">🔗 Connections & teammates</h2>
        <form action={setLinks.bind(null, agent.id)} className="space-y-4">
          <div>
            <div className="label">Connections it can use</div>
            {connections.length === 0 ? (
              <p className="text-sm text-zinc-500">
                None yet. <Link href="/connections" className="accent-text underline">Add a connection</Link>.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {connections.map((c) => (
                  <label key={c.id} className="pill cursor-pointer">
                    <input type="checkbox" name="connections" value={c.id} defaultChecked={hasConn.has(c.id)} />
                    {c.type === "mcp" ? "🔌" : "🪝"} {c.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="label">Teammates it can ask for help</div>
            {others.length === 0 ? (
              <p className="text-sm text-zinc-500">Create another agent first.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {others.map((o) => (
                  <label key={o.id} className="pill cursor-pointer">
                    <input type="checkbox" name="teammates" value={o.id} defaultChecked={hasMate.has(o.id)} />
                    <AgentIcon name={o.name} emoji={o.emoji} size={16} /> {o.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <button className="btn-secondary">Save links</button>
        </form>
      </section>

      <section className="card p-6">
        <h2 className="mb-4 font-semibold">⚙️ Settings</h2>
        <AgentForm action={updateAgent.bind(null, agent.id)} values={agent} submitLabel="Save settings" />
      </section>

      {!agent.isBuilder && (
        <div>
          <p className="mb-3 text-sm text-zinc-400">{agent.name}&apos;s backups are kept even after a delete, so they can be brought back.</p>
          <ConfirmButton action={deleteAgent.bind(null, agent.id)} message={`Delete ${agent.name} and all its memories and chats?`}>
            Delete agent
          </ConfirmButton>
        </div>
      )}
    </div>
  );
}
