"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ArchiveItem } from "@/lib/brain/archives";

const COLOR: Record<string, string> = {
  lesson: "#ffb020", memory: "#3ff0ff", thought: "#c9b8ff", said: "#e7e5fb", activity: "#8983b8", review: "#fb923c", idea: "#f87171", message: "#22d3ee",
};

/** Endless scrolling list of everything in the archives, with search. */
export function ArchiveFeed() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [doneAll, setDoneAll] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const qRef = useRef(q);

  const load = useCallback(async (reset: boolean) => {
    setLoading(true);
    const p = new URLSearchParams();
    if (qRef.current) p.set("q", qRef.current);
    if (!reset && next) p.set("before", next);
    const r = await fetch(`/api/archives?${p}`).then((x) => x.json()).catch(() => ({ items: [], next: null }));
    setItems((old) => (reset ? r.items : [...old, ...r.items.filter((i: ArchiveItem) => !old.some((o) => o.id === i.id))]));
    setNext(r.next);
    setDoneAll(!r.next);
    setLoading(false);
  }, [next]);

  // search (debounced)
  useEffect(() => {
    qRef.current = q;
    const t = setTimeout(() => { setNext(null); load(true); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // load more when the bottom comes into view
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting && !loading && next) load(false); });
    io.observe(el);
    return () => io.disconnect();
  }, [load, loading, next]);

  return (
    <div className="space-y-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} className="input" placeholder="Search everything: memories, thoughts, ideas, reviews, messages…" />
      <ul className="card divide-y divide-zinc-800/70 px-4">
        {items.map((i) => (
          <li key={i.kind + i.id} className="flex gap-3 py-2.5 text-sm">
            <span className="w-20 shrink-0 font-mono text-[10px] uppercase tracking-widest" style={{ color: COLOR[i.kind] ?? "#8983b8" }}>{i.kind}</span>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-zinc-500">{i.who} · {new Date(i.at).toLocaleString()}</div>
              <p className="whitespace-pre-wrap break-words text-zinc-200">{i.text.length > 600 ? i.text.slice(0, 600) + "…" : i.text}</p>
            </div>
          </li>
        ))}
        {items.length === 0 && !loading && <li className="py-6 text-center text-zinc-500">{q ? "Nothing matches." : "The archives are empty."}</li>}
      </ul>
      <div ref={sentinel} className="py-3 text-center font-mono text-[11px] text-zinc-500">
        {loading ? "LOADING…" : doneAll ? (items.length ? "— THE BEGINNING —" : "") : "SCROLL FOR MORE"}
      </div>
    </div>
  );
}
