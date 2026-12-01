import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { addPost, setPostStatus, deletePost } from "@/lib/ops-actions";
import { RoomHeader } from "@/components/room-header";
import { ConfirmButton } from "@/components/confirm-button";
import { DropFile } from "@/components/drop-file";
import { AgentTag, OwnerIcon } from "@/components/icons";

export const dynamic = "force-dynamic";

const day = (d: Date | null) => (d ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "No date yet");

export default async function PublishingPage() {
  const [posts, posted, biz, project] = await Promise.all([
    prisma.post.findMany({ where: { status: { not: "posted" } }, include: { agent: true, business: true }, orderBy: [{ scheduledAt: "asc" }, { createdAt: "asc" }] }),
    prisma.post.findMany({ where: { status: "posted" }, orderBy: { updatedAt: "desc" }, take: 12 }),
    prisma.business.findMany({ orderBy: { name: "asc" } }),
    prisma.project.findFirst({ where: { name: "Publishing" } }),
  ]);
  const now = Date.now();
  const groups = new Map<string, typeof posts>();
  for (const p of posts) { const k = day(p.scheduledAt); groups.set(k, [...(groups.get(k) ?? []), p]); }

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <RoomHeader room="publishing" />
      <p className="text-sm text-zinc-400">
        Everything the station makes goes on this schedule. Drop a file in, pick a time, and post it when it comes up.
        Brain doesn&apos;t post to TikTok or Etsy for you yet, so press &quot;Posted&quot; once it&apos;s live.
      </p>

      <section className="card p-5">
        <h2 className="mb-3 font-display font-bold">Schedule something</h2>
        <form action={addPost} className="space-y-2">
          <DropFile name="file" />
          <div className="grid gap-2 sm:grid-cols-3">
            <input name="title" className="input sm:col-span-2" placeholder="Title (or leave empty to use the file name)" />
            <select name="channel" className="input"><option>tiktok</option><option>etsy</option><option>youtube</option><option>instagram</option><option>blog</option><option>other</option></select>
          </div>
          <textarea name="caption" rows={2} className="input" placeholder="Caption" />
          <div className="grid gap-2 sm:grid-cols-3">
            <input name="when" type="datetime-local" className="input" />
            <select name="businessId" className="input"><option value="">No business</option>{biz.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            <button className="btn-primary">Add to schedule</button>
          </div>
        </form>
      </section>

      {posts.length === 0 && <div className="card p-6 text-center text-zinc-400">Nothing scheduled.</div>}
      {[...groups.entries()].map(([k, list]) => (
        <section key={k} className="space-y-2">
          <div className="eyebrow">{k}</div>
          {list.map((p) => {
            const late = p.scheduledAt && p.scheduledAt.getTime() < now;
            return (
              <div key={p.id} className="card flex flex-wrap items-center gap-3 p-4">
                <span className="font-mono text-xs text-zinc-500">{p.scheduledAt ? p.scheduledAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "--:--"}</span>
                <span className="eyebrow">{p.channel}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.title}</div>
                  {p.caption && <div className="truncate text-sm text-zinc-400">{p.caption}</div>}
                  <div className="text-xs text-zinc-500">
                    {p.agent ? <AgentTag name={p.agent.name} emoji={p.agent.emoji} size={16} /> : <span className="inline-flex items-center gap-1.5 align-middle"><OwnerIcon size={16} />You</span>}{p.business ? ` · ${p.business.name}` : ""}
                    {p.filePath && project && <> · <Link href={`/projects/${project.id}`} className="underline">📎 {p.filePath.split("/").pop()}</Link></>}
                  </div>
                </div>
                {late && <span className="font-mono text-[11px] tracking-widest text-amber-300">● DUE NOW</span>}
                <form action={setPostStatus.bind(null, p.id, "posted")}><button className="btn-primary px-3 py-1.5">Posted</button></form>
                <ConfirmButton action={deletePost.bind(null, p.id)} message="Remove from the schedule?" className="text-xs text-zinc-500 hover:text-red-400">✕</ConfirmButton>
              </div>
            );
          })}
        </section>
      ))}

      {posted.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 font-display font-bold">Recently posted</h2>
          <ul className="divide-y divide-zinc-800/70 text-sm">{posted.map((p) => <li key={p.id} className="py-1.5 text-zinc-400"><span className="eyebrow mr-2">{p.channel}</span>{p.title}</li>)}</ul>
        </section>
      )}
    </div>
  );
}
