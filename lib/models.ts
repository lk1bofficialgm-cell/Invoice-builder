export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 — smart, default" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 — fast + capable" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5 — fastest, cheapest" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2 — most capable" },
] as const;

export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;

export const MEMORY_KINDS = ["fact", "lesson", "skill", "preference"] as const;

export function modelLabel(id: string) {
  return MODELS.find((m) => m.id === id)?.label.split(" — ")[0] ?? id;
}

// Haiku has no server-side refusal fallback; the others do.
export function supportsFallback(model: string) {
  return !model.startsWith("claude-haiku");
}
