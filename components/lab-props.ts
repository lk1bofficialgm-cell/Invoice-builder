// Sci-fi lab prop kit for the 3D station, matching the owner's concept art:
// chamfered purple-grey panels, dark trim, glowing cyan and violet strips.
// Every prop is a THREE.Group standing on y = 0, facing +z. Some return an animation.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type Prop = { group: THREE.Group; update?: (t: number) => void };

// ---------- shared palette (one material each, reused by every prop) ----------
const M = {
  panel: new THREE.MeshStandardMaterial({ color: 0x4a3f7a, roughness: 0.55, metalness: 0.35 }),
  panelLight: new THREE.MeshStandardMaterial({ color: 0x6d5fae, roughness: 0.5, metalness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x1c1733, roughness: 0.6, metalness: 0.4 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x110e20, roughness: 0.7, metalness: 0.3 }),
  white: new THREE.MeshStandardMaterial({ color: 0xc9c5dd, roughness: 0.45, metalness: 0.15 }),
  hazard: new THREE.MeshStandardMaterial({ color: 0xf2a33a, roughness: 0.6 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x3fae4a, roughness: 0.7, flatShading: true }),
  cyan: new THREE.MeshStandardMaterial({ color: 0x3ff0ff, emissive: 0x3ff0ff, emissiveIntensity: 2.2, toneMapped: false }),
  blue: new THREE.MeshStandardMaterial({ color: 0x38a0ff, emissive: 0x2f8cff, emissiveIntensity: 1.8, toneMapped: false }),
  violet: new THREE.MeshStandardMaterial({ color: 0xb46bff, emissive: 0xa855f7, emissiveIntensity: 2.2, toneMapped: false }),
  pink: new THREE.MeshStandardMaterial({ color: 0xff6bd5, emissive: 0xf050c0, emissiveIntensity: 1.6, toneMapped: false }),
  glass: new THREE.MeshStandardMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, depthWrite: false }),
  glassViolet: new THREE.MeshStandardMaterial({ color: 0xb98cff, transparent: true, opacity: 0.25, roughness: 0.05, metalness: 0.1, depthWrite: false }),
  screen: new THREE.MeshBasicMaterial({ color: 0x2d7fff, toneMapped: false }),
};

function rbox(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, r = 0.04) {
  const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.2, h / 2.2, d / 2.2)), m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  return o;
}
function strip(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  return o;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, y = 0, seg = 16) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.position.y = y; o.castShadow = true; o.receiveShadow = true;
  return o;
}
/** A small screen with a painted UI (bars, globe, charts) */
function uiScreen(w: number, h: number, kind: "globe" | "data" | "code" = "data", tint = "#3f9bff") {
  const c = document.createElement("canvas");
  c.width = 256; c.height = Math.max(64, Math.round((256 * h) / w));
  const g = c.getContext("2d")!;
  g.fillStyle = "#06122e"; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = tint; g.fillStyle = tint; g.lineWidth = 3;
  g.strokeRect(4, 4, c.width - 8, c.height - 8);
  if (kind === "globe") {
    const r = c.height * 0.32, cx = c.width * 0.62, cy = c.height * 0.5;
    g.globalAlpha = 0.9; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke();
    for (let i = -2; i <= 2; i++) { g.beginPath(); g.ellipse(cx, cy, r * Math.cos((i / 5) * Math.PI), r, 0, 0, Math.PI * 2); g.stroke(); }
    for (let i = 0; i < 5; i++) g.fillRect(14, 18 + i * (c.height / 7), 40 + ((i * 37) % 50), 6);
  } else {
    for (let i = 0; i < 6; i++) { g.globalAlpha = 0.5 + (i % 3) * 0.2; g.fillRect(14, 16 + i * (c.height / 8), 30 + ((i * 53) % 120), 6); }
    g.globalAlpha = 0.9;
    for (let i = 0; i < 8; i++) { const bh = 10 + ((i * 29) % 40); g.fillRect(c.width - 110 + i * 12, c.height - 14 - bh, 8, bh); }
  }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  return m;
}
function hazardSign(size = 0.18) {
  const s = new THREE.Shape();
  s.moveTo(0, size); s.lineTo(size * 0.95, -size * 0.6); s.lineTo(-size * 0.95, -size * 0.6); s.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), M.hazard);
  const mark = new THREE.Mesh(new THREE.PlaneGeometry(size * 0.12, size * 0.6), M.trim);
  mark.position.set(0, -0.02, 0.002); m.add(mark);
  return m;
}
const G = () => new THREE.Group();

// ---------- props ----------

/** Stasis tube with a floating crystal (concept art top-left). */
export function stasisTube(color: "cyan" | "violet" = "cyan", h = 2.0): Prop {
  const g = G();
  const glow = color === "cyan" ? M.cyan : M.violet;
  g.add(cyl(0.62, 0.7, 0.22, M.dark, 0.11, 8), cyl(0.55, 0.6, 0.12, M.panel, 0.28, 8));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const s = strip(0.14, 0.06, 0.02, glow, Math.sin(a) * 0.61, 0.13, Math.cos(a) * 0.61); s.rotation.y = a; g.add(s); }
  const tube = cyl(0.45, 0.45, h - 0.6, color === "cyan" ? M.glass : M.glassViolet, 0.34 + (h - 0.6) / 2, 24);
  tube.castShadow = false; g.add(tube);
  const column = cyl(0.36, 0.36, h - 0.7, color === "cyan" ? M.blue : M.violet, 0.34 + (h - 0.6) / 2, 16);
  (column.material as THREE.Material) = (column.material as THREE.MeshStandardMaterial).clone();
  Object.assign(column.material as THREE.MeshStandardMaterial, { transparent: true, opacity: 0.18, depthWrite: false });
  g.add(column);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; const rib = rbox(0.08, h - 0.6, 0.08, M.panel, Math.sin(a) * 0.47, 0.34 + (h - 0.6) / 2, Math.cos(a) * 0.47, 0.02); g.add(rib); }
  g.add(cyl(0.58, 0.52, 0.18, M.panel, h - 0.17, 8), cyl(0.4, 0.5, 0.16, M.dark, h - 0.02, 8));
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), glow);
  crystal.scale.set(1, 1.7, 1); crystal.position.y = h / 2 + 0.1; g.add(crystal);
  return { group: g, update: (t) => { crystal.rotation.y = t * 0.8; crystal.position.y = h / 2 + 0.1 + Math.sin(t * 1.4) * 0.07; } };
}

/** Tall server rack with glowing drive bays. */
export function serverRack(h = 2.4): Prop {
  const g = G();
  g.add(rbox(0.9, h, 0.75, M.panel, 0, h / 2, 0, 0.06));
  g.add(rbox(0.76, h - 0.3, 0.06, M.trim, 0, h / 2, 0.36, 0.02));
  const leds: THREE.Mesh[] = [];
  for (let i = 0; i < 7; i++) {
    const y = 0.32 + i * ((h - 0.55) / 7);
    g.add(rbox(0.68, 0.22, 0.04, M.dark, 0, y, 0.4, 0.015));
    g.add(strip(0.34, 0.04, 0.02, i % 3 === 1 ? M.violet : M.cyan, -0.08, y, 0.425));
    const led = strip(0.05, 0.05, 0.02, M.cyan.clone(), 0.24, y, 0.425); leds.push(led); g.add(led);
  }
  g.add(strip(0.04, h - 0.4, 0.02, M.violet, 0.46, h / 2, 0.2));
  return { group: g, update: (t) => leds.forEach((l, i) => { (l.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 6 + i * 1.9) > 0.3 ? 3 : 0.3; }) };
}

/** Holographic globe on a pedestal. */
export function holoGlobe(): Prop {
  const g = G();
  g.add(cyl(0.42, 0.5, 0.2, M.dark, 0.1, 8), cyl(0.3, 0.36, 0.12, M.panel, 0.26, 8));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.02, 6, 32), M.cyan); ring.rotation.x = Math.PI / 2; ring.position.y = 0.33; g.add(ring);
  const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 2), new THREE.MeshBasicMaterial({ color: 0x4fb6ff, wireframe: true, transparent: true, opacity: 0.65, toneMapped: false }));
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), new THREE.MeshBasicMaterial({ color: 0x1f6bff, transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }));
  globe.position.y = core.position.y = 0.82; g.add(globe, core);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.06, 0.4, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  beam.position.y = 0.52; g.add(beam);
  return { group: g, update: (t) => { globe.rotation.y = t * 0.5; core.rotation.y = t * 0.5; } };
}

/** Command desk with three screens and a chair. */
export function monitorDesk(): Prop {
  const g = G();
  g.add(rbox(2.0, 0.08, 0.8, M.panelLight, 0, 0.78, 0));
  g.add(rbox(0.6, 0.74, 0.72, M.panel, -0.68, 0.37, 0), rbox(0.6, 0.74, 0.72, M.panel, 0.68, 0.37, 0));
  for (const x of [-0.68, 0.68]) { g.add(strip(0.4, 0.04, 0.02, M.cyan, x, 0.5, 0.365)); g.add(strip(0.4, 0.04, 0.02, M.cyan, x, 0.25, 0.365)); }
  g.add(strip(0.04, 0.6, 0.02, M.violet, -0.99, 0.4, 0.2));
  const screens: [number, number, number, "globe" | "data"][] = [[-0.62, 0.55, 0.32, "data"], [0, 0.75, 0.42, "globe"], [0.62, 0.55, 0.32, "data"]];
  for (const [x, w, hh, k] of screens) {
    const mon = rbox(w + 0.06, hh + 0.06, 0.04, M.trim, x, 1.2, -0.22, 0.015);
    mon.rotation.y = -x * 0.35; g.add(mon);
    const s = uiScreen(w, hh, k); s.position.set(x, 1.2, -0.195); s.rotation.y = -x * 0.35; g.add(s);
    g.add(strip(0.04, 0.3, 0.04, M.trim, x, 0.95, -0.25));
  }
  g.add(rbox(0.6, 0.03, 0.18, M.trim, 0, 0.835, 0.12, 0.01));
  // chair
  const ch = G(); ch.position.set(0, 0, 0.75);
  ch.add(cyl(0.04, 0.04, 0.4, M.trim, 0.25, 6), rbox(0.48, 0.08, 0.46, M.dark, 0, 0.48, 0), rbox(0.46, 0.55, 0.08, M.dark, 0, 0.8, 0.22), strip(0.05, 0.3, 0.02, M.cyan, 0, 0.82, 0.265));
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; ch.add(strip(0.3, 0.03, 0.04, M.trim, Math.sin(a) * 0.14, 0.04, Math.cos(a) * 0.14)).children.at(-1)!.rotation.y = a + Math.PI / 2; }
  g.add(ch);
  return { group: g };
}

/** Chemistry bench with glowing flasks and a test-tube rack. */
export function chemBench(): Prop {
  const g = G();
  g.add(rbox(1.7, 0.08, 0.7, M.panelLight, 0, 0.8, 0), rbox(0.55, 0.76, 0.62, M.panel, 0.52, 0.38, 0), rbox(0.08, 0.76, 0.6, M.panel, -0.78, 0.38, 0));
  g.add(strip(0.38, 0.04, 0.02, M.cyan, 0.52, 0.55, 0.32), strip(0.38, 0.04, 0.02, M.cyan, 0.52, 0.3, 0.32));
  const flaskGeo = new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.13, 0.05], [0.04, 0.22], [0.04, 0.32], [0, 0.32]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
  const liquids = [M.cyan, M.violet, M.pink, M.blue];
  [[-0.55, 0.84, 0], [-0.25, 0.84, 0.1], [0.1, 0.84, -0.05]].forEach(([x, y, z], i) => {
    const f = new THREE.Mesh(flaskGeo, M.glass); f.position.set(x, y, z); f.scale.setScalar(1 + (i % 2) * 0.4); g.add(f);
    const liq = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.08, 12), liquids[i]); liq.position.set(x, y + 0.04, z); liq.scale.setScalar(1 + (i % 2) * 0.4); g.add(liq);
  });
  g.add(rbox(0.5, 0.04, 0.14, M.trim, 0.45, 0.92, -0.12, 0.01));
  for (let i = 0; i < 5; i++) { const tt = cyl(0.025, 0.025, 0.22, M.glass, 1.0, 8); tt.position.set(0.27 + i * 0.09, 1.0, -0.12); g.add(tt); const l = cyl(0.022, 0.022, 0.1, liquids[i % 4], 0.94, 8); l.position.set(0.27 + i * 0.09, 0.94, -0.12); g.add(l); }
  return { group: g };
}

/** White industrial robot arm (animated). */
export function robotArm(): Prop {
  const g = G();
  g.add(cyl(0.4, 0.46, 0.14, M.white, 0.07, 8), cyl(0.3, 0.3, 0.1, M.trim, 0.19, 8));
  const turret = G(); turret.position.y = 0.24; g.add(turret);
  turret.add(rbox(0.36, 0.3, 0.36, M.white, 0, 0.15, 0, 0.05));
  const shoulder = G(); shoulder.position.y = 0.32; turret.add(shoulder);
  shoulder.add(rbox(0.18, 0.8, 0.2, M.white, 0, 0.4, 0, 0.05), cyl(0.12, 0.12, 0.24, M.trim, 0, 10).rotateZ(Math.PI / 2));
  const elbow = G(); elbow.position.y = 0.8; shoulder.add(elbow);
  elbow.add(cyl(0.11, 0.11, 0.24, M.dark, 0, 10).rotateZ(Math.PI / 2), rbox(0.15, 0.65, 0.17, M.white, 0, 0.32, 0, 0.04));
  const wrist = G(); wrist.position.y = 0.65; elbow.add(wrist);
  wrist.add(cyl(0.09, 0.1, 0.14, M.dark, 0.05, 10), cyl(0.05, 0.05, 0.04, M.violet, 0.14, 10));
  return { group: g, update: (t) => { turret.rotation.y = Math.sin(t * 0.4) * 0.9; shoulder.rotation.x = -0.35 + Math.sin(t * 0.7) * 0.25; elbow.rotation.x = 0.9 + Math.sin(t * 0.7 + 1) * 0.35; wrist.rotation.x = 0.5; } };
}

/** Supply crate with glowing strips. */
export function crate(variant: "cyan" | "violet" = "cyan", s = 1): Prop {
  const g = G();
  g.add(rbox(0.9 * s, 0.62 * s, 0.62 * s, M.panel, 0, 0.31 * s, 0, 0.07 * s));
  g.add(rbox(0.94 * s, 0.1 * s, 0.66 * s, M.dark, 0, 0.58 * s, 0, 0.03 * s));
  const m = variant === "cyan" ? M.cyan : M.violet;
  g.add(strip(0.05 * s, 0.32 * s, 0.02, m, -0.12 * s, 0.3 * s, 0.315 * s), strip(0.05 * s, 0.32 * s, 0.02, m, 0.0, 0.3 * s, 0.315 * s));
  g.add(strip(0.5 * s, 0.04 * s, 0.02, m, 0, 0.62 * s, 0.335 * s));
  return { group: g };
}

/** Barrel with glowing bands and a hazard sign. */
export function hazardBarrel(): Prop {
  const g = G();
  g.add(cyl(0.28, 0.28, 0.85, M.dark, 0.425, 16), cyl(0.29, 0.29, 0.05, M.cyan, 0.2, 16), cyl(0.29, 0.29, 0.05, M.cyan, 0.68, 16), cyl(0.22, 0.22, 0.02, M.panel, 0.86, 16));
  const sign = hazardSign(0.12); sign.position.set(0, 0.45, 0.285); g.add(sign);
  return { group: g };
}

/** Glowing arch gate. */
export function archGate(w = 2.2, h = 2.6): Prop {
  const g = G();
  for (const sx of [-1, 1]) {
    g.add(rbox(0.36, h, 0.5, M.panel, sx * (w / 2), h / 2, 0, 0.06));
    g.add(strip(0.04, h - 0.6, 0.02, M.cyan, sx * (w / 2 - 0.18), h / 2, 0.255));
    g.add(rbox(0.5, 0.3, 0.6, M.dark, sx * (w / 2), 0.15, 0, 0.05));
  }
  g.add(rbox(w + 0.36, 0.4, 0.5, M.panel, 0, h, 0, 0.06), strip(w * 0.5, 0.05, 0.02, M.cyan, 0, h + 0.05, 0.255));
  return { group: g };
}

/** Terminal kiosk with an angled screen and a hazard label. */
export function kiosk(): Prop {
  const g = G();
  g.add(rbox(0.7, 1.0, 0.55, M.white, 0, 0.5, 0, 0.06), rbox(0.6, 0.12, 0.5, M.panel, 0, 0.06, 0, 0.03));
  const head = rbox(0.66, 0.5, 0.18, M.panel, 0, 1.25, -0.05, 0.05); head.rotation.x = -0.35; g.add(head);
  const s = uiScreen(0.5, 0.34, "data"); s.position.set(0, 1.27, 0.05); s.rotation.x = -0.35; g.add(s);
  const sign = hazardSign(0.1); sign.position.set(0, 0.45, 0.28); g.add(sign);
  g.add(strip(0.5, 0.03, 0.02, M.cyan, 0, 0.9, 0.28));
  return { group: g };
}

/** Light pillar with a glowing core. */
export function lightPillar(color: "cyan" | "violet" = "violet", h = 1.8): Prop {
  const g = G();
  g.add(rbox(0.34, 0.16, 0.34, M.dark, 0, 0.08, 0, 0.03), rbox(0.3, 0.1, 0.3, M.dark, 0, h - 0.05, 0, 0.03));
  const core = cyl(0.07, 0.07, h - 0.25, color === "cyan" ? M.cyan : M.violet, h / 2, 10);
  core.castShadow = false; g.add(core);
  return { group: g };
}

/** Potted plant (the one bit of green in the lab). */
export function plant(): Prop {
  const g = G();
  g.add(rbox(0.38, 0.34, 0.38, M.panel, 0, 0.17, 0, 0.04), strip(0.3, 0.03, 0.02, M.cyan, 0, 0.3, 0.195));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.6, 3), M.leaf);
    leaf.position.set(Math.sin(a) * 0.12, 0.6, Math.cos(a) * 0.12);
    leaf.rotation.set(Math.cos(a) * 0.6, 0, -Math.sin(a) * 0.6);
    leaf.scale.set(1, 1, 0.35); leaf.castShadow = true; g.add(leaf);
  }
  return { group: g };
}

/** Shelf of boxes and glowing vials. */
export function shelf(): Prop {
  const g = G();
  for (const x of [-0.6, 0.6]) for (const z of [-0.22, 0.22]) g.add(rbox(0.06, 1.8, 0.06, M.dark, x, 0.9, z, 0.015));
  for (let i = 0; i < 4; i++) {
    const y = 0.15 + i * 0.52;
    g.add(rbox(1.3, 0.05, 0.5, M.panel, 0, y, 0, 0.015), strip(1.2, 0.02, 0.02, i % 2 ? M.violet : M.cyan, 0, y - 0.03, 0.25));
    if (i < 3) for (let k = 0; k < 3; k++) {
      if ((i + k) % 2) g.add(rbox(0.28, 0.22, 0.3, M.panelLight, -0.38 + k * 0.38, y + 0.14, 0, 0.03));
      else for (let v = 0; v < 3; v++) g.add(cyl(0.04, 0.04, 0.16, [M.cyan, M.violet, M.blue][v], y + 0.1, 8).translateX(-0.48 + k * 0.38 + v * 0.1));
    }
  }
  return { group: g };
}

/** Security camera on a post (sweeps side to side). */
export function securityCam(h = 2.2): Prop {
  const g = G();
  g.add(cyl(0.04, 0.05, h, M.dark, h / 2, 8));
  const head = G(); head.position.y = h; g.add(head);
  head.add(rbox(0.22, 0.18, 0.4, M.white, 0, 0, 0.12, 0.04));
  const lens = cyl(0.06, 0.07, 0.05, M.violet, 0, 10); lens.rotation.x = Math.PI / 2; lens.position.set(0, 0, 0.34); head.add(lens);
  return { group: g, update: (t) => { head.rotation.y = Math.sin(t * 0.5) * 0.8; head.rotation.x = 0.25; } };
}

/** Med-bay bed. */
export function medBed(): Prop {
  const g = G();
  g.add(rbox(0.9, 0.35, 1.9, M.panel, 0, 0.3, 0, 0.06), rbox(0.8, 0.12, 1.75, M.blue.clone(), 0, 0.53, 0.02, 0.05), rbox(0.5, 0.1, 0.3, M.white, 0, 0.62, -0.7, 0.05));
  g.add(strip(0.04, 0.12, 1.5, M.cyan, 0.455, 0.3, 0), strip(0.04, 0.12, 1.5, M.cyan, -0.455, 0.3, 0));
  ((g.children[1] as THREE.Mesh).material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25;
  return { group: g };
}

/** Lay a prop into a parent at (x, z) turned by ry, and register its animation. */
export function place(parent: THREE.Object3D, anim: ((t: number, dt: number) => void)[], p: Prop, x: number, z: number, ry = 0, s = 1) {
  p.group.position.set(x, 0, z);
  p.group.rotation.y = ry;
  p.group.scale.setScalar(s);
  parent.add(p.group);
  if (p.update) anim.push((t) => p.update!(t));
  return p.group;
}

// Building blocks for whole rooms (walls, trims) in the same style
export const LabMat = M;
export { rbox as labBox, strip as labStrip, uiScreen as labScreen };
