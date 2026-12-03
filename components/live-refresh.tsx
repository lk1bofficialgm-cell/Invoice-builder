"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Re-reads the page's server data every few seconds while the tab is visible, and shows when it last did. */
export function LiveRefresh({ seconds = 30, syncedAt }: { seconds?: number; syncedAt: string | null }) {
  const router = useRouter();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const pull = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, seconds * 1000);
    return () => { clearInterval(tick); clearInterval(pull); };
  }, [router, seconds]);
  const age = syncedAt ? Math.max(0, Math.round((now - new Date(syncedAt).getTime()) / 1000)) : null;
  const fresh = age != null && age < 15 * 60;
  const label = age == null ? "waiting for the first sync" : age < 90 ? `updated ${age}s ago` : age < 5400 ? `updated ${Math.round(age / 60)} min ago` : `updated ${Math.round(age / 3600)} h ago`;
  return (
    <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-widest" style={{ color: fresh ? "#5eead4" : "#a1a1aa" }} aria-live="polite">
      <span className="relative inline-flex h-2.5 w-2.5">
        {fresh && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: "#2dd4bf" }} />}
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full" style={{ background: fresh ? "#2dd4bf" : "#52525b" }} />
      </span>
      {fresh ? "Live" : "Idle"} · {label}
    </span>
  );
}
