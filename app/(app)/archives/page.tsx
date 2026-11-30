import { prisma } from "@/lib/prisma";
import { RoomHeader, Stat } from "@/components/room-header";
import { ArchiveFeed } from "@/components/archive-feed";

export const dynamic = "force-dynamic";

export default async function ArchivesPage() {
  const [mem, th, act] = await Promise.all([prisma.memory.count(), prisma.thought.count(), prisma.activity.count()]);
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-8">
      <RoomHeader room="archives">
        <a href="/api/archives/vault" className="btn-secondary">Download as Obsidian vault</a>
      </RoomHeader>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="Memories" value={String(mem)} />
        <Stat label="Thoughts" value={String(th)} />
        <Stat label="Actions" value={String(act)} />
      </div>
      <ArchiveFeed />
      <p className="text-xs text-zinc-500">
        The vault download is a folder of linked Markdown notes. Unzip it and open the folder in Obsidian.
      </p>
    </div>
  );
}
