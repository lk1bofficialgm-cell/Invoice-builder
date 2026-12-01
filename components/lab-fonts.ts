// The app's real fonts for text drawn on 3D screens. next/font gives every
// family a generated name, so we read the names from the CSS variables the
// layout sets on <body> instead of hard-coding them.

type Kind = "display" | "body" | "mono";
const VARS: Record<Kind, [string, string]> = {
  display: ["--font-display", "'Arial Narrow', 'Segoe UI', sans-serif"],
  body: ["--font-body", "system-ui, 'Segoe UI', sans-serif"],
  mono: ["--font-mono", "ui-monospace, 'SF Mono', Menlo, monospace"],
};
const found: Partial<Record<Kind, string>> = {};

function family(kind: Kind) {
  if (found[kind]) return found[kind]!;
  const [name, fallback] = VARS[kind];
  const own = typeof document === "undefined" ? "" : getComputedStyle(document.body).getPropertyValue(name).trim();
  if (!own) return fallback;
  return (found[kind] = `${own}, ${fallback}`);
}

/** Canvas font strings: headings, body text, numbers and labels. */
export const fontDisplay = (px: number, weight = 700) => `${weight} ${px}px ${family("display")}`;
export const fontBody = (px: number, weight = 400) => `${weight} ${px}px ${family("body")}`;
export const fontMono = (px: number, weight = 500) => `${weight} ${px}px ${family("mono")}`;

/** Resolves once the three families are loaded and usable on a canvas (or right away if that can't be checked). */
export function labFontsReady(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts) return Promise.resolve();
  const sample = "Station 0123456789 $.,-·";
  const loads = [fontDisplay(48, 800), fontDisplay(48, 700), fontBody(24, 400), fontBody(24, 600), fontMono(24, 500), fontMono(24, 600)]
    .map((f) => document.fonts.load(f, sample).catch(() => []));
  return Promise.all(loads).then(() => document.fonts.ready).then(() => undefined, () => undefined);
}
