// The station: rooms around a central deck. Each status an agent can have
// sends it to a room. x/y are the room's centre on the 2D map and w/h its size,
// all as % of the map picture (public/ui/station-map.webp); angle is where the
// room sits on the 3D ring (degrees, 0 = right, 90 = front, -90 = back).

export const ROOMS = {
  research: { name: "Research Lab", icon: "🔬", color: "#38bdf8", x: 19.2, y: 19.8, w: 19.3, h: 18, angle: -126, job: "Finds what sells and why" },
  war: { name: "War Room", icon: "🗺️", color: "#f87171", x: 39.6, y: 18.9, w: 18.6, h: 19.8, angle: -90, job: "Decides what to keep, drop, or start" },
  archives: { name: "Archives", icon: "🗃️", color: "#818cf8", x: 60.5, y: 18.6, w: 19.1, h: 20.1, angle: -54, job: "Every memory and idea, ever" },
  publishing: { name: "Publishing Bay", icon: "🚀", color: "#e879f9", x: 81, y: 19.8, w: 18.9, h: 17.8, angle: -18, job: "Schedules everything that goes out" },
  workshop: { name: "Workshop", icon: "💻", color: "#4ade80", x: 21.1, y: 48.4, w: 25.9, h: 19.5, angle: -162, job: "Code, tools and testing" },
  quarters: { name: "Quarters", icon: "🎲", color: "#a3e635", x: 50, y: 48.5, w: 22.9, h: 30, angle: 126, job: "Bar and poker table for off-duty agents" },
  factory: { name: "Factory", icon: "🏭", color: "#f472b6", x: 78.4, y: 48.7, w: 26.2, h: 20.8, angle: 18, job: "Makes the products the businesses sell" },
  comms: { name: "Comms Lab", icon: "📡", color: "#22d3ee", x: 20.2, y: 77.7, w: 21.4, h: 20.2, angle: 162, job: "Drafts replies to every message" },
  review: { name: "Review Bay", icon: "🛎️", color: "#fb923c", x: 50, y: 78, w: 23.7, h: 18.1, angle: 90, job: "Work waiting for your OK" },
  treasury: { name: "Treasury", icon: "💰", color: "#facc15", x: 79.8, y: 77.6, w: 22.1, h: 20.9, angle: 54, job: "Money in, money out" },
} as const;
export type RoomId = keyof typeof ROOMS;

const S = (room: RoomId, verb: string) => ({ room, verb, ...pick(room) });
function pick(room: RoomId) {
  const r = ROOMS[room];
  return { name: r.name, icon: r.icon, color: r.color, x: r.x, y: r.y };
}

/** Every status an agent can report, and the room it sends them to. */
export const STATIONS = {
  researching: S("research", "Researching"),
  browsing: S("research", "Browsing the web"),
  thinking: S("war", "Planning"),
  remembering: S("archives", "Sorting memories"),
  publishing: S("publishing", "Publishing"),
  coding: S("workshop", "Coding"),
  testing: S("workshop", "Testing"),
  idle: S("quarters", "Off duty"),
  designing: S("factory", "Making products"),
  writing: S("comms", "Writing"),
  waiting: S("review", "Waiting for your review"),
  accounting: S("treasury", "Counting money"),
  budgeting: S("treasury", "Counting tokens in the Token Vault"),
} as const;

export type Status = keyof typeof STATIONS;
export const STATUSES = Object.keys(STATIONS) as Status[];

export function station(status: string) {
  return STATIONS[(status in STATIONS ? status : "idle") as Status];
}

// Agents that haven't reported in a while drift back to quarters.
export const STALE_MS = 15 * 60 * 1000;
