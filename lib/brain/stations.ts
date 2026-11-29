// The command base: each status is a station agents walk to.
// Positions are % of the map (x, y).

export const STATIONS = {
  researching: { name: "Data Archive", icon: "🗄️", x: 16, y: 11, color: "#38bdf8", verb: "Researching" },
  thinking: { name: "Neural Core", icon: "🧠", x: 50, y: 11, color: "#a78bfa", verb: "Thinking" },
  browsing: { name: "Holo Net", icon: "🌐", x: 84, y: 11, color: "#22d3ee", verb: "Browsing the web" },
  coding: { name: "Code Terminal", icon: "💻", x: 16, y: 41, color: "#4ade80", verb: "Coding" },
  idle: { name: "Docking Bay", icon: "🛸", x: 50, y: 41, color: "#94a3b8", verb: "Standing by" },
  designing: { name: "Fabricator", icon: "🛠️", x: 84, y: 41, color: "#f472b6", verb: "Building / designing" },
  writing: { name: "Comms Deck", icon: "📡", x: 16, y: 70, color: "#fbbf24", verb: "Writing" },
  waiting: { name: "Review Bay", icon: "🛎️", x: 50, y: 70, color: "#fb923c", verb: "Waiting for your review" },
  testing: { name: "Sim Lab", icon: "🧪", x: 84, y: 70, color: "#f87171", verb: "Testing" },
} as const;

export type Status = keyof typeof STATIONS;
export const STATUSES = Object.keys(STATIONS) as Status[];

export function station(status: string) {
  return STATIONS[(status in STATIONS ? status : "idle") as Status];
}

// Agents that haven't reported in a while drift back to the dock.
export const STALE_MS = 15 * 60 * 1000;
