import { prisma } from "@/lib/prisma";
import { addInboxMessage, saveDraft, setMessageStatus } from "@/lib/ops-actions";
import { RoomHeader } from "@/components/room-header";
import { CopyButton } from "@/components/copy-button";

export const dynamic = "force-dynamic";

export default async function CommsPage() {
  const [open, closed, biz] = await Promise.all([
    prisma.inboxMessage.findMany({ where: { status: { in: ["new", "drafted"] } }, include: { agent: true, business: true }, orderBy: { receivedAt: "desc" } }),
    prisma.inboxMessage.findMany({ where: { status: { in: ["done", "ignored"] } }, orderBy: { updatedAt: "desc" }, take: 15 }),
    prisma.business.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <RoomHeader room="comms" />
      <p className="text-sm text-zinc-400">
        Messages that need an answer. Agents write a reply draft; you copy it, send it yourself, and mark it done.
        In Claude Code, an agent can pull in emails with your Gmail connector and draft every reply.
      </p>

      {open.length === 0 && <div className="card p-6 text-center text-zinc-400">Inbox zero. Paste a message below, or ask an agent to check your email.</div>}

      {open.map((m) => (
        <section key={m.id} className="card space-y-3 p-5">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="eyebrow">{m.channel}</span>
            <span className="font-semibold">{m.subject || "(no subject)"}</span>
            <span className="text-sm text-zinc-400">from {m.sender || "unknown"}{m.business ? ` · ${m.business.name}` : ""}</span>
            <span className="ml-auto font-mono text-[11px] tracking-widest" style={{ color: m.status === "drafted" ? "#4ade80" : "#ffb020" }}>
              ● {m.status === "drafted" ? `DRAFT READY${m.agent ? ` · ${m.agent.name}` : ""}` : "NEEDS A REPLY"}
            </span>
          </div>
          <p className="whitespace-pre-wrap border-l-2 border-zinc-700 pl-3 text-sm text-zinc-300">{m.body}</p>
          <form action={saveDraft.bind(null, m.id)} className="space-y-2">
            <textarea name="draft" defaultValue={m.draft} rows={m.draft ? 5 : 3} className="input" placeholder="Reply draft…" />
            <div className="flex flex-wrap gap-2">
              <button className="btn-secondary">Save draft</button>
              {m.draft && <CopyButton text={m.draft} />}
            </div>
          </form>
          <div className="flex gap-2">
            <form action={setMessageStatus.bind(null, m.id, "done")}><button className="btn-primary px-3 py-1.5">Sent · mark done</button></form>
            <form action={setMessageStatus.bind(null, m.id, "ignored")}><button className="btn-secondary px-3 py-1.5">Ignore</button></form>
          </div>
        </section>
      ))}

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Add a message</h2>
        <form action={addInboxMessage} className="space-y-2">
          <div className="grid gap-2 sm:grid-cols-3">
            <select name="channel" className="input"><option>email</option><option>etsy</option><option>tiktok</option><option>fiverr</option><option>other</option></select>
            <input name="sender" className="input" placeholder="From" />
            <select name="businessId" className="input"><option value="">No business</option>{biz.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
          </div>
          <input name="subject" className="input" placeholder="Subject" />
          <textarea name="body" rows={4} className="input" placeholder="Paste the message" required />
          <button className="btn-primary">Add to inbox</button>
        </form>
      </section>

      {closed.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 font-display font-bold">Answered</h2>
          <ul className="divide-y divide-zinc-800/70 text-sm">
            {closed.map((m) => (
              <li key={m.id} className="flex items-center gap-3 py-1.5">
                <span className="eyebrow w-16">{m.status}</span>
                <span className="min-w-0 flex-1 truncate text-zinc-400">{m.subject || m.body.slice(0, 80)}</span>
                <form action={setMessageStatus.bind(null, m.id, "new")}><button className="text-xs text-zinc-500 hover:text-white">reopen</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
