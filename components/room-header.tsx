import { ROOMS, type RoomId } from "@/lib/brain/stations";
import { RoomIcon } from "./icons";

export function RoomHeader({ room, children }: { room: RoomId; children?: React.ReactNode }) {
  const r = ROOMS[room];
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3 md:gap-4">
        <RoomIcon id={room} size={72} className="h-14 w-14 md:h-[72px] md:w-[72px]" />
        <div className="min-w-0">
          <div className="eyebrow mb-1" style={{ color: r.color }}>Station · Room</div>
          <h1 className="font-display text-4xl font-bold md:text-5xl">{r.name}</h1>
          <p className="text-sm text-zinc-400">{r.job}</p>
        </div>
      </div>
      {children}
    </header>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "good" | "bad" | "warn" }) {
  const color = tone === "good" ? "#4ade80" : tone === "bad" ? "#ff4d6d" : tone === "warn" ? "#ffb020" : "#fff";
  return (
    <div className="card px-4 py-3">
      <div className="eyebrow text-[10px]">{label}</div>
      <div className="font-display text-3xl font-bold leading-tight" style={{ color }}>{value}</div>
    </div>
  );
}
