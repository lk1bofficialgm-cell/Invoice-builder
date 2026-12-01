import { prisma } from "@/lib/prisma";
import { createConnection, toggleConnection, deleteConnection } from "@/lib/actions";
import { ConfirmButton } from "@/components/confirm-button";
import { AgentTag } from "@/components/icons";

export default async function ConnectionsPage() {
  const connections = await prisma.connection.findMany({ include: { agents: true }, orderBy: { createdAt: "asc" } });
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <header>
        <div className="eyebrow mb-1">Network</div>
        <h1 className="font-display text-4xl font-bold md:text-5xl">Connections</h1>
        <p className="text-sm text-zinc-400">
          Outside tools your agents can use when they run on the Claude API. Give a connection to an agent on its Train page.
          (When agents run through Claude Code, they use Claude Code&apos;s own tools and connections.)
        </p>
      </header>

      <form action={createConnection} className="card grid gap-3 p-5 sm:grid-cols-2">
        <div>
          <label className="label">Name</label>
          <input name="name" className="input" placeholder="github-tools" required />
        </div>
        <div>
          <label className="label">Type</label>
          <select name="type" className="input">
            <option value="mcp">MCP server (remote URL)</option>
            <option value="webhook">Webhook (POSTs JSON)</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="label">URL</label>
          <input name="url" type="url" className="input" placeholder="https://…" required />
        </div>
        <div>
          <label className="label">Token (optional)</label>
          <input name="token" type="password" className="input" placeholder="Sent as a Bearer token" autoComplete="off" />
        </div>
        <div>
          <label className="label">Notes for the agent</label>
          <input name="notes" className="input" placeholder="What it's for" />
        </div>
        <div className="sm:col-span-2">
          <button className="btn-primary">Add connection</button>
        </div>
      </form>

      {connections.length === 0 ? (
        <div className="card p-8 text-center text-zinc-400">No connections yet.</div>
      ) : (
        <ul className="space-y-2">
          {connections.map((c) => (
            <li key={c.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <div className="font-semibold">
                  {c.type === "mcp" ? "🔌" : "🪝"} {c.name}{" "}
                  <span className={`pill ${c.enabled ? "" : "opacity-50"}`}>{c.enabled ? "on" : "off"}</span>
                </div>
                <div className="truncate text-xs text-zinc-500">{c.url}</div>
                <div className="text-xs text-zinc-400">
                  Used by: {c.agents.length ? <span className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 align-middle">{c.agents.map((a) => <AgentTag key={a.id} name={a.name} emoji={a.emoji} size={16} />)}</span> : "nobody yet"}
                </div>
              </div>
              <div className="flex gap-2">
                <form action={toggleConnection.bind(null, c.id)}>
                  <button className="btn-secondary px-3 py-1.5">{c.enabled ? "Turn off" : "Turn on"}</button>
                </form>
                <ConfirmButton action={deleteConnection.bind(null, c.id)} message={`Delete ${c.name}?`} className="btn-danger px-3 py-1.5">
                  Delete
                </ConfirmButton>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
