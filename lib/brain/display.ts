// Turns stored Claude API messages into simple chat bubbles for the UI.

export type Part = { kind: "text"; text: string } | { kind: "tool"; name: string; ok?: boolean };
export type Bubble = { role: "user" | "assistant"; parts: Part[] };

type Block = { type: string; text?: string; name?: string; is_error?: boolean };
type StoredMsg = { role: string; content: string | Block[] };

export function toBubbles(messages: unknown): Bubble[] {
  const out: Bubble[] = [];
  for (const m of (messages as StoredMsg[]) ?? []) {
    if (m.role === "user") {
      if (typeof m.content === "string") {
        out.push({ role: "user", parts: [{ kind: "text", text: m.content }] });
        continue;
      }
      // tool results: mark the matching tool pills as failed if needed
      const last = out[out.length - 1];
      for (const b of m.content) {
        if (b.type === "tool_result" && b.is_error && last?.role === "assistant") {
          const pill = last.parts.find((p) => p.kind === "tool" && p.ok === undefined);
          if (pill && pill.kind === "tool") pill.ok = false;
        }
      }
      continue;
    }
    if (m.role !== "assistant" || typeof m.content === "string") continue;
    let bubble = out[out.length - 1];
    if (!bubble || bubble.role !== "assistant") {
      bubble = { role: "assistant", parts: [] };
      out.push(bubble);
    }
    for (const b of m.content) {
      if (b.type === "text" && b.text) bubble.parts.push({ kind: "text", text: b.text });
      else if ((b.type === "tool_use" || b.type === "server_tool_use" || b.type === "mcp_tool_use") && b.name)
        bubble.parts.push({ kind: "tool", name: b.name });
    }
  }
  return out;
}

export function bubbleText(b: Bubble) {
  return b.parts.filter((p): p is { kind: "text"; text: string } => p.kind === "text").map((p) => p.text).join("\n\n");
}
