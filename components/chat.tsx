"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AgentIcon } from "./icons";
import { teach } from "@/lib/actions";
import type { Bubble, Part } from "@/lib/brain/display";

type Props = {
  agent: { id: string; name: string; emoji: string };
  conversationId: string | null;
  initial: Bubble[];
  apiReady: boolean;
};

export function Chat({ agent, conversationId, initial, apiReady }: Props) {
  const [bubbles, setBubbles] = useState<Bubble[]>(initial);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [convoId, setConvoId] = useState(conversationId);
  const [teachAt, setTeachAt] = useState<number | null>(null);
  const [teachText, setTeachText] = useState("");
  const [note, setNote] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Braces matter: newer browsers return a Promise from scrollIntoView, and React would try to call it as a cleanup.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [bubbles]);

  function updateLast(fn: (parts: Part[]) => Part[]) {
    setBubbles((bs) => {
      const copy = [...bs];
      const last = copy[copy.length - 1];
      copy[copy.length - 1] = { ...last, parts: fn([...last.parts]) };
      return copy;
    });
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setBusy(true);
    setNote("");
    setBubbles((bs) => [...bs, { role: "user", parts: [{ kind: "text", text }] }, { role: "assistant", parts: [] }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId: agent.id, conversationId: convoId, message: text }),
      });
      if (!res.ok || !res.body) throw new Error(await res.text());
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "conversation") {
            setConvoId(ev.id);
            window.history.replaceState(null, "", `?c=${ev.id}`);
          } else if (ev.type === "text") {
            updateLast((p) => {
              const last = p[p.length - 1];
              if (last?.kind === "text") p[p.length - 1] = { kind: "text", text: last.text + ev.text };
              else p.push({ kind: "text", text: ev.text.replace(/^\n+/, "") });
              return p;
            });
          } else if (ev.type === "tool") {
            updateLast((p) => [...p, { kind: "tool", name: ev.name }]);
          } else if (ev.type === "tool_done" && !ev.ok) {
            updateLast((p) => {
              const i = p.map((x) => x.kind === "tool" && x.name === ev.name && x.ok === undefined).lastIndexOf(true);
              if (i >= 0) p[i] = { kind: "tool", name: ev.name, ok: false };
              return p;
            });
          } else if (ev.type === "error") {
            updateLast((p) => [...p, { kind: "text", text: `⚠️ ${ev.message}` }]);
          }
        }
      }
    } catch (err) {
      updateLast((p) => [...p, { kind: "text", text: `⚠️ ${err instanceof Error ? err.message : "Something went wrong"}` }]);
    } finally {
      setBusy(false);
      router.refresh();
    }
  }

  async function reflect() {
    if (!convoId) return;
    setNote("Reflecting on this chat…");
    const res = await fetch("/api/reflect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: convoId }),
    });
    const data = await res.json();
    setNote(res.ok ? `Saved ${data.lessons.length} new ${data.lessons.length === 1 ? "memory" : "memories"} from this chat.` : `Couldn't reflect: ${data.error}`);
  }

  async function saveTeach() {
    if (!teachText.trim()) return;
    await teach(agent.id, teachText);
    setTeachText("");
    setTeachAt(null);
    setNote(`${agent.name} learned that.`);
  }

  return (
    <div className="flex h-[calc(100vh-4rem)] flex-col md:h-screen">
      <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-950/50 px-4 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-3">
          <AgentIcon name={agent.name} emoji={agent.emoji} size={40} />
          <div className="min-w-0">
            <div className="eyebrow text-[9px]">Comms channel</div>
            <div className="truncate font-display text-2xl font-bold uppercase leading-none tracking-wide">{agent.name}</div>
          </div>
        </div>
        <div className="flex gap-2">
          {convoId && apiReady && <button onClick={reflect} className="btn-secondary px-3 py-1.5" title="Turn this chat into memories">🪞 Reflect</button>}
          <Link href={`/agents/${agent.id}`} className="btn-secondary px-3 py-1.5">Train</Link>
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {!apiReady && (
          <div className="card mx-auto max-w-2xl p-5 text-sm text-zinc-300">
            <div className="mb-1 font-semibold">💡 Working through Claude Code for now</div>
            In-app chat needs a Claude API key, which you haven&apos;t added yet (that&apos;s fine — no cost). To put {agent.name} to work,
            open Claude Code and say something like:
            <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-zinc-950 p-3 text-xs text-zinc-200">Use the brain tools: become {agent.name} and …your task…</pre>
            <p className="mt-2">You&apos;ll see {agent.name} move around the Command Base while it works. Setup is in <Link href="/settings" className="accent-text underline">Settings</Link>.</p>
          </div>
        )}
        {bubbles.length === 0 && apiReady && (
          <p className="mt-10 text-center text-zinc-500">Say hi to {agent.name}. Teach it things — it remembers.</p>
        )}
        {bubbles.map((b, i) => (
          <div key={i} className={b.role === "user" ? "flex justify-end" : ""}>
            <div className={`max-w-[85%] ${b.role === "user" ? "px-4 py-2 text-white" : "border-l-2 py-1 pl-4"}`}
              style={b.role === "user"
                ? { background: "linear-gradient(100deg, color-mix(in srgb, var(--accent) 85%, transparent), color-mix(in srgb, var(--accent) 50%, #ff3fb4))", clipPath: "polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)" }
                : { borderColor: "var(--cyan)", boxShadow: "-8px 0 18px -14px var(--cyan)" }}>
              {b.parts.length === 0 && busy && i === bubbles.length - 1 && (
                <span className="dot-blink text-zinc-400"><span>•</span><span>•</span><span>•</span></span>
              )}
              {b.parts.map((p, j) =>
                p.kind === "text" ? (
                  <p key={j} className="whitespace-pre-wrap break-words text-sm leading-relaxed">{p.text}</p>
                ) : (
                  <span key={j} className={`pill my-1 mr-1 ${p.ok === false ? "border-red-800 text-red-300" : ""}`}>⚡ {p.name.replace(/_/g, " ")}</span>
                ),
              )}
              {b.role === "assistant" && b.parts.length > 0 && !(busy && i === bubbles.length - 1) && (
                teachAt === i ? (
                  <div className="mt-2 flex gap-2">
                    <input value={teachText} onChange={(e) => setTeachText(e.target.value)} className="input py-1.5"
                      placeholder="What should it do differently next time?" autoFocus
                      onKeyDown={(e) => e.key === "Enter" && saveTeach()} />
                    <button onClick={saveTeach} className="btn-primary px-3 py-1.5">Teach</button>
                  </div>
                ) : (
                  <button onClick={() => setTeachAt(i)} className="mt-1 text-xs text-zinc-500 hover:text-zinc-300">🎓 teach</button>
                )
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {note && <div className="px-4 pb-1 text-xs text-zinc-400">{note}</div>}
      <form onSubmit={send} className="flex gap-2 border-t border-zinc-800 p-3">
        <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={1}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          className="input resize-none" placeholder={apiReady ? `Message ${agent.name}…` : "Add an API key to chat here"} disabled={!apiReady} />
        <button className="btn-primary" disabled={busy || !apiReady || !input.trim()}>Send</button>
      </form>
    </div>
  );
}
