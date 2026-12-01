"use client";

import { useRef, useState } from "react";

/** Drag-and-drop file box that still works as a normal file input. */
export function DropFile({ name }: { name: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<string>("");
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault(); setOver(false);
        if (ref.current && e.dataTransfer.files.length) { ref.current.files = e.dataTransfer.files; setFile(e.dataTransfer.files[0].name); }
      }}
      className="flex cursor-pointer flex-col items-center justify-center gap-1 border border-dashed px-4 py-6 text-center text-sm transition"
      style={{ borderColor: over ? "var(--cyan)" : "#34305a", background: over ? "rgba(63,240,255,0.06)" : "transparent" }}
    >
      <span className="font-display text-lg font-bold uppercase tracking-widest text-zinc-200">{file || "Drop a file here"}</span>
      <span className="text-xs text-zinc-500">{file ? "Ready to schedule" : "Video, image or text · up to 4 MB · or click to pick"}</span>
      <input ref={ref} type="file" name={name} className="hidden" onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")} />
    </label>
  );
}
