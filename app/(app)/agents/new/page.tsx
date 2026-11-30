import { AgentForm } from "@/components/agent-form";
import { createAgent } from "@/lib/actions";

export default function NewAgentPage() {
  return (
    <div className="mx-auto max-w-2xl p-4 md:p-8">
      <div className="eyebrow mb-1">Crew · Recruit</div>
      <h1 className="mb-1 font-display text-2xl font-bold md:text-3xl">New agent</h1>
      <p className="mb-6 text-sm text-zinc-400">Give it a name and a job. It starts with an empty memory and learns as you train it.</p>
      <div className="card p-6">
        <AgentForm action={createAgent} submitLabel="Create agent" />
      </div>
    </div>
  );
}
