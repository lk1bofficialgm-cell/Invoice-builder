import { ROOMS, type RoomId } from "@/lib/brain/stations";

export function RoomHeader({ room, children }: { room: RoomId; children?: React.ReactNode }) {
  const r = ROOMS[room];
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="eyebrow mb-1" style={{ color: r.color }}>Station · Room</div>
        <h1 className="font-display text-2xl font-bold md:text-3xl">
          <span className="mr-2">{r.icon}</span>{r.name}
        </h1>
        <p className="text-sm text-zinc-400">{r.job}</p>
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
      <div className="font-display text-2xl font-bold" style={{ color }}>{value}</div>
    </div>
  );
}
