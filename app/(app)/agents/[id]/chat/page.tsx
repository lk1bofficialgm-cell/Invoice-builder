import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { Chat } from "@/components/chat";
import { toBubbles } from "@/lib/brain/display";
import { apiConfigured } from "@/lib/brain/run";
import { deleteConversation } from "@/lib/actions";

export default async function ChatPage({ params, searchParams }: { params: { id: string }; searchParams: { c?: string } }) {
  const agent = await prisma.agent.findUnique({ where: { id: params.id } });
  if (!agent) notFound();
  const chats = await prisma.conversation.findMany({
    where: { agentId: agent.id },
    select: { id: true, title: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 50,
  });
  const current = searchParams.c
    ? await prisma.conversation.findFirst({ where: { id: searchParams.c, agentId: agent.id } })
    : null;

  return (
    <div className="flex">
      <aside className="hidden w-56 shrink-0 border-r border-zinc-800 p-3 lg:block">
        <Link href={`/agents/${agent.id}/chat`} className="btn-primary mb-3 w-full">+ New chat</Link>
        <ul className="space-y-1 text-sm">
          {chats.map((c) => (
            <li key={c.id} className="group flex items-center gap-1">
              <Link href={`?c=${c.id}`} className={`flex-1 truncate rounded-lg px-2 py-1.5 hover:bg-zinc-800 ${current?.id === c.id ? "bg-zinc-800" : ""}`}>
                {c.title}
              </Link>
              <form action={deleteConversation.bind(null, c.id, agent.id)}>
                <button className="hidden px-1 text-xs text-zinc-500 hover:text-red-400 group-hover:block" title="Delete chat">✕</button>
              </form>
            </li>
          ))}
        </ul>
      </aside>
      <div className="min-w-0 flex-1">
        <Chat
          key={current?.id ?? "new"}
          agent={{ id: agent.id, name: agent.name, emoji: agent.emoji }}
          conversationId={current?.id ?? null}
          initial={current ? toBubbles(current.messages) : []}
          apiReady={apiConfigured()}
        />
      </div>
    </div>
  );
}
