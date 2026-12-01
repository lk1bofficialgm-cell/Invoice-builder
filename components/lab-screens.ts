// Sharp data screens for the 3D station. Everything is drawn on a canvas in
// "design pixels" and scaled up, so the text stays crisp when the camera flies
// right up to a screen. Screens only ever show numbers they are given.

import * as THREE from "three";
import { fontBody, fontDisplay, fontMono } from "./lab-fonts";

/** How sharp to draw: canvas pixels per design pixel, and texture filtering. */
export type ScreenQuality = { scale: number; anisotropy: number };
export const DEFAULT_QUALITY: ScreenQuality = { scale: 2, anisotropy: 4 };

export type ScreenRow = {
  label: string;
  value?: string;
  /** 0..1: draws a thin bar under the row. Only pass a real ratio. */
  frac?: number;
  color?: string;
};
export type ScreenSpec = {
  title: string;
  /** The one big number. */
  big?: string;
  bigLabel?: string;
  tone?: "good" | "bad";
  rows?: ScreenRow[];
  /** A bar split into parts (real counts only). */
  split?: { label: string; value: number; color: string }[];
  /** Small line at the bottom. */
  note?: string;
  /** Shown when there are no rows and no split. */
  empty?: string;
};

const INK = "#f4f2ff";
const SOFT = "#b9b4e3";
const MUTED = "#8a84ba";
export const GOOD = "#4ade80";
export const BAD = "#fb7185";
export const NO_DATA = "No data yet";

type Ctx = CanvasRenderingContext2D;

function spacing(g: Ctx, px: number) {
  // letter spacing on canvas is newer than the rest of the API; skipping it is fine
  (g as unknown as { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Text cut with "…" so it fits maxW. */
export function fit(g: Ctx, text: string, maxW: number) {
  if (g.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

/** Word-wrap into at most maxLines lines; the last one is cut with "…". */
export function wrapLines(g: Ctx, text: string, maxW: number, maxLines: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (line && g.measureText(test).width > maxW) {
      if (out.length === maxLines - 1) { out.push(fit(g, `${line} ${words.slice(i).join(" ")}`, maxW)); return out; }
      out.push(line);
      line = words[i];
    } else line = test;
  }
  if (line) out.push(fit(g, line, maxW));
  return out;
}

function roundRect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Dark glass background with a colour strip, a faint grid and corner marks. */
export function screenBackdrop(g: Ctx, W: number, H: number, color: string, strip = 6, lit = false) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#0d0b2a");
  bg.addColorStop(1, "#05051a");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // glow from the top edge in the room's colour
  const top = g.createLinearGradient(0, 0, 0, H * 0.55);
  top.addColorStop(0, color + (lit ? "66" : "38"));
  top.addColorStop(1, color + (lit ? "14" : "00"));
  g.fillStyle = top;
  g.fillRect(0, 0, W, lit ? H : H * 0.55);
  g.strokeStyle = "rgba(255,255,255,0.035)";
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 40; x < W; x += 40) { g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, H); }
  for (let y = 40; y < H; y += 40) { g.moveTo(0, y + 0.5); g.lineTo(W, y + 0.5); }
  g.stroke();
  g.fillStyle = color;
  g.fillRect(0, 0, W, strip);
  g.strokeStyle = color;
  g.lineWidth = 2;
  const m = 14, c = 22;
  g.beginPath();
  g.moveTo(m, H - m - c); g.lineTo(m, H - m); g.lineTo(m + c, H - m);
  g.moveTo(W - m - c, H - m); g.lineTo(W - m, H - m); g.lineTo(W - m, H - m - c);
  g.stroke();
}

function makeCanvas(W: number, H: number, q: ScreenQuality) {
  const c = document.createElement("canvas");
  c.width = Math.round(W * q.scale);
  c.height = Math.round(H * q.scale);
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = q.anisotropy;
  const begin = () => { g.setTransform(q.scale, 0, 0, q.scale, 0, 0); g.clearRect(0, 0, W, H); g.textAlign = "left"; g.textBaseline = "alphabetic"; g.globalAlpha = 1; spacing(g, 0); };
  return { g, tex, begin };
}

// ---------- room data screen ----------
export type DataScreen = {
  mesh: THREE.Mesh;
  w: number; h: number;
  draw: (s: ScreenSpec) => void;
  /** Draw the last data again (after the fonts arrive). */
  redraw: () => void;
};

/** A room's wall screen: one big number, a label, a few supporting lines. */
export function makeDataScreen(color: string, w = 2.4, h = 1.35, q: ScreenQuality = DEFAULT_QUALITY): DataScreen {
  const W = 800, H = Math.round((W * h) / w);
  const { g, tex, begin } = makeCanvas(W, H, q);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
  let last: ScreenSpec | null = null;
  let lastKey = "";
  const P = 40;

  function paint(s: ScreenSpec) {
    begin();
    screenBackdrop(g, W, H, color);
    // title + live mark
    g.fillStyle = color;
    g.font = fontMono(21, 600);
    spacing(g, 3);
    g.fillText(fit(g, s.title.toUpperCase(), W - P * 2 - 110), P, 60);
    g.textAlign = "right";
    g.fillStyle = MUTED;
    g.font = fontMono(15, 500);
    g.fillText("LIVE", W - P, 58);
    spacing(g, 0);
    g.fillStyle = color;
    g.beginPath(); g.arc(W - P - 66, 52, 5, 0, Math.PI * 2); g.fill();
    g.textAlign = "left";

    let y = 86;
    if (s.big !== undefined) {
      const size = 126;
      g.font = fontDisplay(size, 800);
      // shrink a long number rather than cut it
      const bw = g.measureText(s.big).width;
      const k = Math.min(1, (W - P * 2) / bw);
      g.font = fontDisplay(Math.floor(size * k), 800);
      g.fillStyle = s.tone === "good" ? GOOD : s.tone === "bad" ? BAD : INK;
      g.fillText(s.big, P - 2, 184);
      const used = g.measureText(s.big).width;
      if (s.bigLabel) {
        g.font = fontBody(26, 500);
        g.fillStyle = SOFT;
        const room = W - P - (P + used + 22);
        if (room > 150) {
          const lines = wrapLines(g, s.bigLabel, room, 2);
          lines.forEach((l, i) => g.fillText(l, P + used + 22, 184 - (lines.length - 1 - i) * 32));
          y = 212;
        } else { g.fillText(fit(g, s.bigLabel, W - P * 2), P, 220); y = 244; }
      } else y = 212;
      g.fillStyle = "rgba(255,255,255,0.1)";
      g.fillRect(P, y - 4, W - P * 2, 1);
      y += 10;
    }

    const bottom = H - (s.note ? 46 : 22);
    const rows = s.rows ?? [];
    const split = (s.split ?? []).filter((p) => p.value > 0);
    const splitH = s.split ? 84 : 0;
    if (!rows.length && !split.length && s.empty) {
      g.font = fontBody(26, 500);
      g.fillStyle = MUTED;
      g.fillText(s.empty, P, y + 34);
    }
    for (const r of rows) {
      const rowH = r.frac !== undefined ? 54 : 42;
      if (y + rowH > bottom - (split.length ? splitH : 0) + 6) break;
      g.font = fontMono(22, 500);
      const vw = r.value ? g.measureText(r.value).width : 0;
      if (r.value) { g.textAlign = "right"; g.fillStyle = INK; g.fillText(r.value, W - P, y + 30); g.textAlign = "left"; }
      g.font = fontBody(25, 500);
      g.fillStyle = SOFT;
      g.fillText(fit(g, r.label, W - P * 2 - vw - 24), P, y + 30);
      if (r.frac !== undefined) {
        g.fillStyle = "rgba(255,255,255,0.09)";
        g.fillRect(P, y + 42, W - P * 2, 5);
        g.fillStyle = r.color ?? color;
        g.fillRect(P, y + 42, Math.max(r.frac > 0 ? 5 : 0, (W - P * 2) * Math.min(1, Math.max(0, r.frac))), 5);
      }
      y += rowH;
    }
    if (s.split) {
      // right under the big number when it has the screen to itself, otherwise along the bottom
      const by = rows.length ? Math.max(y + 8, bottom - splitH + 10) : y + 26;
      const total = split.reduce((n, p) => n + p.value, 0);
      if (!total) {
        g.font = fontBody(25, 500);
        g.fillStyle = MUTED;
        g.fillText(s.empty ?? NO_DATA, P, by + 30);
      } else {
        let x = P;
        const full = W - P * 2 - (split.length - 1) * 4;
        for (const p of split) {
          const pw = (full * p.value) / total;
          g.fillStyle = p.color;
          g.fillRect(x, by, pw, 12);
          x += pw + 4;
        }
        // legend: every part, including the empty ones
        let lx = P;
        for (const p of s.split) {
          g.fillStyle = p.color;
          g.fillRect(lx, by + 30, 12, 12);
          g.font = fontMono(22, 600);
          g.fillStyle = INK;
          const n = String(p.value);
          g.fillText(n, lx + 20, by + 43);
          const nw = g.measureText(n).width;
          g.font = fontBody(22, 500);
          g.fillStyle = SOFT;
          g.fillText(p.label, lx + 28 + nw, by + 43);
          lx += 28 + nw + g.measureText(p.label).width + 34;
        }
      }
    }
    if (s.note) {
      g.font = fontMono(15, 500);
      spacing(g, 1.5);
      g.fillStyle = MUTED;
      g.fillText(fit(g, s.note.toUpperCase(), W - P * 2 - 40), P + 4, H - 22);
      spacing(g, 0);
    }
    tex.needsUpdate = true;
  }

  return {
    mesh, w, h,
    draw(s) {
      const key = JSON.stringify(s);
      if (key === lastKey) return;
      lastKey = key; last = s;
      paint(s);
    },
    redraw() { if (last) paint(last); },
  };
}

// ---------- the three monitors of the desk model ----------
export type DeskCrew = { name: string; verb: string; detail: string; log: string[]; color: string };
export type DeskScreens = {
  group: THREE.Group;
  /** The middle monitor (what the camera aims at). */
  center: THREE.Mesh;
  draw: (room: string, crew: DeskCrew[]) => void;
  redraw: () => void;
};

// Where the desk model's three monitors are, in "model heights" (the model is 1 tall, standing on y = 0, centred):
// [x, y, z, turn, width]. Measured from public/models/lab/desk.glb.
const DESK_MONITORS: [number, number, number, number, number][] = [
  [-0.4345, 0.869, -0.2944, 0.51, 0.432],
  [0, 0.871, -0.408, 0, 0.468],
  [0.439, 0.869, -0.294, -0.515, 0.432],
];
const DESK_MON_H = 0.236;

/** Live pictures for the desk's monitors: who is here, what they're doing, their last steps. */
export function makeDeskScreens(color: string, q: ScreenQuality = DEFAULT_QUALITY): DeskScreens {
  const H = 250;
  const group = new THREE.Group();
  const panes = DESK_MONITORS.map(([x, y, z, ry, w]) => {
    const W = Math.round((H * w) / DESK_MON_H);
    const cv = makeCanvas(W, H, q);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, DESK_MON_H), new THREE.MeshBasicMaterial({ map: cv.tex, toneMapped: false, fog: false }));
    const lift = 0.004;
    mesh.position.set(x + Math.sin(ry) * lift, y, z + Math.cos(ry) * lift);
    mesh.rotation.y = ry;
    group.add(mesh);
    return { ...cv, W, mesh };
  });
  let last: [string, DeskCrew[]] | null = null;
  let lastKey = "";
  const X = 24;

  function head(p: (typeof panes)[number], title: string) {
    p.begin();
    screenBackdrop(p.g, p.W, H, color, 5, true);
    p.g.fillStyle = color;
    p.g.font = fontMono(17, 600);
    spacing(p.g, 2.5);
    p.g.fillText(fit(p.g, title.toUpperCase(), p.W - X * 2), X, 42);
    spacing(p.g, 0);
  }

  function paint(room: string, crew: DeskCrew[]) {
    const [L, C, R] = panes;
    // left: who is here
    head(L, "Crew here");
    if (!crew.length) { L.g.font = fontBody(24, 500); L.g.fillStyle = MUTED; L.g.fillText("No one here", X, 92); }
    const shown = crew.length > 3 ? 2 : 3;
    crew.slice(0, shown).forEach((a, i) => {
      const y = 96 + i * 62;
      L.g.fillStyle = a.color;
      L.g.beginPath(); L.g.arc(X + 8, y - 12, 7, 0, Math.PI * 2); L.g.fill();
      L.g.font = fontDisplay(40, 800);
      L.g.fillStyle = INK;
      L.g.fillText(fit(L.g, a.name.toUpperCase(), L.W - X * 2 - 30), X + 28, y);
      L.g.font = fontBody(20, 500);
      L.g.fillStyle = SOFT;
      L.g.fillText(fit(L.g, a.verb, L.W - X * 2 - 30), X + 28, y + 25);
    });
    if (crew.length > shown) { L.g.font = fontMono(16, 600); L.g.fillStyle = MUTED; L.g.fillText(`+${crew.length - shown} MORE`, X + 28, H - 20); }
    L.tex.needsUpdate = true;

    // middle: what the first one is doing right now
    head(C, room);
    const a = crew[0];
    if (!a) {
      C.g.font = fontDisplay(64, 800); C.g.fillStyle = MUTED; C.g.fillText("QUIET", X, 122);
      C.g.font = fontBody(22, 500); C.g.fillText("No one is working here right now", X, 158);
    } else {
      C.g.font = fontDisplay(68, 800); C.g.fillStyle = INK;
      C.g.fillText(fit(C.g, a.name.toUpperCase(), C.W - X * 2), X - 2, 112);
      C.g.font = fontBody(25, 500); C.g.fillStyle = INK;
      wrapLines(C.g, a.detail || a.verb, C.W - X * 2, 2).forEach((l, i) => C.g.fillText(l, X, 152 + i * 32));
      C.g.fillStyle = a.color; C.g.fillRect(X, H - 34, 12, 12);
      C.g.font = fontMono(16, 600); spacing(C.g, 1.5); C.g.fillStyle = a.color; C.g.fillText(a.verb.toUpperCase(), X + 22, H - 23); spacing(C.g, 0);
    }
    C.tex.needsUpdate = true;

    // right: their last steps
    head(R, "Latest");
    const lines = crew.flatMap((c) => c.log.slice(0, crew.length > 1 ? 2 : 3).map((t) => ({ who: c.name, t }))).slice(0, 3);
    if (!lines.length) { R.g.font = fontBody(24, 500); R.g.fillStyle = MUTED; R.g.fillText(NO_DATA, X, 92); }
    lines.forEach((l, i) => {
      const y = 82 + i * 60;
      R.g.font = fontMono(15, 600); spacing(R.g, 1.5); R.g.fillStyle = color; R.g.fillText(l.who.toUpperCase(), X, y); spacing(R.g, 0);
      R.g.font = fontBody(22, 500); R.g.fillStyle = INK;
      R.g.fillText(fit(R.g, l.t, R.W - X * 2), X, y + 28);
    });
    R.tex.needsUpdate = true;
  }

  return {
    group,
    center: panes[1].mesh,
    draw(room, crew) {
      const key = room + JSON.stringify(crew);
      if (key === lastKey) return;
      lastKey = key; last = [room, crew];
      paint(room, crew);
    },
    redraw() { if (last) paint(...last); },
  };
}

// ---------- small pictures used on screens (crew badges) ----------
const pictures = new Map<string, HTMLImageElement | null>();
/** A picture from /public for drawing on a canvas. Returns it once loaded; calls onLoad when it arrives later. */
export function picture(url: string, onLoad: () => void): HTMLImageElement | null {
  const have = pictures.get(url);
  if (have === null) return null;
  if (have) {
    if (have.complete && have.naturalWidth) return have;
    have.addEventListener("load", onLoad, { once: true });
    return null;
  }
  const img = new Image();
  img.decoding = "async";
  pictures.set(url, img);
  img.addEventListener("load", onLoad, { once: true });
  img.addEventListener("error", () => pictures.set(url, null), { once: true });
  img.src = url;
  return null;
}

export { roundRect, spacing as letterSpacing, makeCanvas, INK, SOFT, MUTED };
