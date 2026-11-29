import { addMemory, deleteMemory } from "@/lib/actions";
import { MEMORY_KINDS } from "@/lib/models";

type M = { id: string; content: string; kind: string; source: string; createdAt: Date };

const KIND_ICON: Record<string, string> = { fact: "📌", lesson: "🎓", skill: "🧩", preference: "❤️" };

export function MemoryList({ agentId, memories }: { agentId: string | null; memories: M[] }) {
  return (
    <div className="space-y-4">
      <form action={addMemory.bind(null, agentId)} className="flex flex-col gap-2 sm:flex-row">
        <input name="content" className="input" placeholder="Teach something… e.g. “I prefer short bullet answers”" required />
        <select name="kind" className="input sm:w-36" defaultValue="fact">
          {MEMORY_KINDS.map((k) => <option key={k} value={k}>{KIND_ICON[k]} {k}</option>)}
        </select>
        <button className="btn-primary shrink-0">Add</button>
      </form>
      {memories.length === 0 ? (
        <p className="text-sm text-zinc-500">No memories yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-800">
          {memories.map((m) => (
            <li key={m.id} className="flex items-start gap-3 py-2">
              <span title={m.kind}>{KIND_ICON[m.kind] ?? "•"}</span>
              <div className="min-w-0 flex-1">
                <p className="break-words text-sm">{m.content}</p>
                <p className="text-xs text-zinc-500">
                  {m.kind} · from {m.source} · {m.createdAt.toLocaleDateString()}
                </p>
              </div>
              <form action={deleteMemory.bind(null, m.id)}>
                <button className="text-xs text-zinc-500 hover:text-red-400" title="Forget">✕</button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
