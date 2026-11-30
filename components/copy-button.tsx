"use client";

import { useState } from "react";

export function CopyButton({ text, label = "Copy reply" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button type="button" className="btn-secondary"
      onClick={() => { navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 1500); }}>
      {ok ? "Copied ✓" : label}
    </button>
  );
}
