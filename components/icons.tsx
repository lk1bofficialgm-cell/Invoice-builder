/* eslint-disable @next/next/no-img-element -- small fixed-size badges served straight from /public */
import type { RoomId } from "@/lib/brain/stations";

// Crew members that have their own badge in public/ui/crew. Anyone else
// (agents the owner creates later) falls back to their emoji.
const CREW_BADGES = new Set(["tetsu", "ren", "hikari", "kiyomi", "ryuuji", "yume", "daichi", "sora", "hayate", "kanon", "kura"]);

export function hasCrewBadge(name: string) {
  return CREW_BADGES.has(name.trim().toLowerCase());
}

type Size = {
  /** Width and height in px. */
  size?: number;
  /** Fill the parent box instead (the parent sets the size; its font-size sets the emoji size). */
  fill?: boolean;
  className?: string;
};

function box(size: number, fill: boolean | undefined) {
  return fill ? undefined : { width: size, height: size };
}

/** The neon hexagon badge for a station room. */
export function RoomIcon({ id, size = 24, fill, className = "" }: { id: RoomId } & Size) {
  return (
    <img src={`/ui/rooms/${id}.webp`} width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false}
      className={`inline-block shrink-0 select-none ${fill ? "h-full w-full" : ""} ${className}`} style={box(size, fill)} />
  );
}

/** An agent's round crew badge, or their emoji when they have no badge yet. */
export function AgentIcon({ name, emoji, size = 24, fill, className = "" }: { name: string; emoji?: string | null } & Size) {
  if (hasCrewBadge(name)) {
    return (
      <img src={`/ui/crew/${name.trim().toLowerCase()}.webp`} width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false}
        className={`inline-block shrink-0 select-none ${fill ? "h-full w-full" : ""} ${className}`} style={box(size, fill)} />
    );
  }
  return (
    <span aria-hidden="true"
      className={`inline-grid shrink-0 select-none place-items-center rounded-full bg-zinc-950 leading-none ring-1 ring-inset ring-zinc-600 ${fill ? "h-full w-full text-[0.56em]" : ""} ${className}`}
      style={fill ? undefined : { width: size, height: size, fontSize: Math.round(size * 0.56) }}>
      {emoji || "🤖"}
    </span>
  );
}

/** Badge and name side by side, for bylines and lists. */
export function AgentTag({ name, emoji, size = 18, className = "" }: { name: string; emoji?: string | null; size?: number; className?: string }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 align-middle ${className}`}>
      <AgentIcon name={name} emoji={emoji} size={size} />
      <span className="truncate">{name}</span>
    </span>
  );
}

/** The owner's crown badge. */
export function OwnerIcon({ size = 24, className = "" }: { size?: number; className?: string }) {
  return <img src="/ui/crew/owner.webp" width={size} height={size} alt="" loading="lazy" decoding="async" draggable={false} className={`inline-block shrink-0 select-none ${className}`} style={{ width: size, height: size }} />;
}

/** The app logo (the brain badge). */
export function LogoIcon({ size = 36, className = "" }: { size?: number; className?: string }) {
  return <img src="/ui/crew/logo.webp" width={size} height={size} alt="" decoding="async" draggable={false} className={`inline-block shrink-0 select-none ${className}`} style={{ width: size, height: size }} />;
}
