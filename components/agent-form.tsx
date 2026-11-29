import { MODELS, EFFORTS } from "@/lib/models";

type AgentValues = {
  name?: string;
  emoji?: string;
  role?: string;
  instructions?: string;
  model?: string;
  effort?: string;
};

export function AgentForm({
  action,
  values = {},
  submitLabel,
}: {
  action: (f: FormData) => Promise<void>;
  values?: AgentValues;
  submitLabel: string;
}) {
  return (
    <form action={action} className="space-y-4">
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <div>
          <label className="label" htmlFor="emoji">Emoji</label>
          <input id="emoji" name="emoji" className="input text-center" defaultValue={values.emoji ?? "🤖"} maxLength={8} />
        </div>
        <div>
          <label className="label" htmlFor="name">Name</label>
          <input id="name" name="name" className="input" defaultValue={values.name} required placeholder="Ava" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="role">Role</label>
        <input id="role" name="role" className="input" defaultValue={values.role} placeholder="Researches topics and writes short reports" />
      </div>
      <div>
        <label className="label" htmlFor="instructions">Instructions & personality</label>
        <textarea id="instructions" name="instructions" rows={6} className="input" defaultValue={values.instructions}
          placeholder="How it should talk, what it should and shouldn't do, how it should work…" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="model">Claude model</label>
          <select id="model" name="model" className="input" defaultValue={values.model ?? "claude-haiku-5-5"}>
            {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="effort">Effort (how hard it thinks)</label>
          <select id="effort" name="effort" className="input" defaultValue={values.effort ?? "medium"}>
            {EFFORTS.map((e) => <option key={e} value={e}>{e}</option>)}
          </select>
        </div>
      </div>
      <button type="submit" className="btn-primary">{submitLabel}</button>
    </form>
  );
}
