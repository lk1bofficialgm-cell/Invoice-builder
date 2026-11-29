// Procedural 3D workbenches for the Command Base lab (designed by Prism).
// Every bench shares a base (top, frame, drawers, pegboard with tools, lamp,
// power strip) and gets props for its job. No lights: glow comes from
// emissive materials and the lab's bloom pass.

import * as THREE from "three";

export type BenchKind = "code" | "research" | "fabricate" | "write" | "test" | "review";
export interface Bench {
  group: THREE.Group;
  /** t = seconds since start. Animates moving parts and redraws screens (call ~4x a second is fine). */
  update(t: number): void;
}

const TOP_Y = 1.0;
const W = 3.0;
const D = 1.2;

// ---------- small helpers ----------
const std = (color: THREE.ColorRepresentation, metalness = 0.6, roughness = 0.4) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });
const glowMat = (color: THREE.ColorRepresentation, i = 2) =>
  new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: i, toneMapped: false });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent?: THREE.Object3D) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}
const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D) =>
  mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z, p);
const cyl = (rt: number, rb: number, h: number, mat: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D, seg = 16) =>
  mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z, p);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A live screen: a canvas texture redrawn by `paint`. */
function liveScreen(w: number, h: number, paint: (g: CanvasRenderingContext2D, t: number) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  paint(g, 0);
  return {
    tex,
    draw(t: number) {
      paint(g, t);
      tex.needsUpdate = true;
    },
  };
}

function codePaint(color: string) {
  const lines = Array.from({ length: 36 }, () => ({ i: Math.floor(Math.random() * 4), len: 20 + Math.random() * 130, hi: Math.random() > 0.72 }));
  return (g: CanvasRenderingContext2D, t: number) => {
    g.fillStyle = "#050a12";
    g.fillRect(0, 0, 256, 160);
    const off = Math.floor(t * 3) % lines.length;
    for (let k = 0; k < 13; k++) {
      const l = lines[(k + off) % lines.length];
      g.fillStyle = l.hi ? "#e2e8f0" : color;
      g.globalAlpha = 0.85;
      g.fillRect(10 + l.i * 14, 10 + k * 11, l.len, 5);
    }
    g.globalAlpha = 1;
    if (Math.floor(t * 2) % 2) { g.fillStyle = color; g.fillRect(10, 153, 8, 5); }
  };
}

// ---------- shared base bench ----------
function baseBench(accent: string, opts: { drawers?: boolean; pegboard?: boolean; lamp?: boolean } = {}) {
  const g = new THREE.Group();
  const frame = std("#262b3d", 0.85, 0.35);
  const top = std("#3a4258", 0.8, 0.3);
  const dark = std("#14161f", 0.5, 0.6);
  const steel = std("#9aa3b8", 1, 0.25);

  // top + glowing front edge
  box(W, 0.08, D, top, 0, TOP_Y, 0, g);
  box(W, 0.02, 0.02, glowMat(accent, 2.5), 0, TOP_Y - 0.02, D / 2 + 0.005, g);
  // legs, crossbars, lower shelf
  for (const x of [-W / 2 + 0.06, W / 2 - 0.06]) for (const z of [-D / 2 + 0.06, D / 2 - 0.06]) box(0.07, TOP_Y - 0.04, 0.07, frame, x, (TOP_Y - 0.04) / 2, z, g);
  for (const z of [-D / 2 + 0.06, D / 2 - 0.06]) box(W - 0.1, 0.05, 0.05, frame, 0, 0.25, z, g);
  box(W - 0.14, 0.04, D - 0.14, dark, 0, 0.27, 0, g);

  // drawer cabinet (right side)
  if (opts.drawers !== false) {
    box(0.78, 0.7, D - 0.12, frame, W / 2 - 0.5, TOP_Y - 0.4, 0, g);
    for (let i = 0; i < 3; i++) {
      const y = TOP_Y - 0.16 - i * 0.22;
      box(0.7, 0.19, 0.03, steel, W / 2 - 0.5, y, D / 2 - 0.05, g);
      box(0.22, 0.025, 0.04, dark, W / 2 - 0.5, y, D / 2 - 0.02, g);
    }
  }

  // pegboard with dot texture and hanging tools
  if (opts.pegboard !== false) {
    const peg = canvasTex(256, 128, (c) => {
      c.fillStyle = "#2b3145";
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = "#151824";
      for (let x = 8; x < 256; x += 14) for (let y = 8; y < 128; y += 14) { c.beginPath(); c.arc(x, y, 2.2, 0, Math.PI * 2); c.fill(); }
    });
    const board = mesh(new THREE.BoxGeometry(W, 1.2, 0.04), new THREE.MeshStandardMaterial({ map: peg, metalness: 0.4, roughness: 0.6 }), 0, TOP_Y + 0.66, -D / 2 + 0.02, g);
    board.receiveShadow = true;
    const toolMat = std("#c9ced8", 1, 0.3);
    const handle = std(accent, 0.2, 0.5);
    const zf = -D / 2 + 0.07;
    // wrench
    box(0.05, 0.42, 0.02, toolMat, -1.1, TOP_Y + 0.75, zf, g);
    const jaw = mesh(new THREE.TorusGeometry(0.06, 0.02, 6, 14, Math.PI * 1.5), toolMat, -1.1, TOP_Y + 0.99, zf, g);
    jaw.rotation.z = Math.PI * 0.75;
    // hammer
    box(0.04, 0.4, 0.04, handle, -0.75, TOP_Y + 0.72, zf, g);
    box(0.2, 0.08, 0.07, std("#5b6275", 0.9, 0.3), -0.75, TOP_Y + 0.95, zf, g);
    // screwdriver
    cyl(0.035, 0.035, 0.16, handle, -0.45, TOP_Y + 0.92, zf, g, 8);
    cyl(0.01, 0.01, 0.24, toolMat, -0.45, TOP_Y + 0.72, zf, g, 6);
    // a shelf strip
    box(W - 0.2, 0.03, 0.14, frame, 0, TOP_Y + 1.15, -D / 2 + 0.1, g);
  }

  // power strip with status LEDs (on the top, back edge)
  box(0.7, 0.05, 0.08, dark, 0.4, TOP_Y + 0.065, -D / 2 + 0.12, g);
  const ledOn = glowMat("#4ade80", 3);
  const ledAcc = glowMat(accent, 3);
  for (let i = 0; i < 4; i++) box(0.04, 0.015, 0.02, i % 2 ? ledAcc : ledOn, 0.18 + i * 0.13, TOP_Y + 0.095, -D / 2 + 0.16, g);

  // articulated desk lamp (left back corner)
  let lampHead: THREE.Object3D | null = null;
  if (opts.lamp !== false) {
    const lamp = new THREE.Group();
    lamp.position.set(-W / 2 + 0.3, TOP_Y + 0.04, -D / 2 + 0.3);
    g.add(lamp);
    cyl(0.12, 0.14, 0.04, steel, 0, 0.02, 0, lamp);
    const arm1 = new THREE.Group();
    arm1.position.y = 0.04;
    arm1.rotation.z = -0.35;
    lamp.add(arm1);
    cyl(0.018, 0.018, 0.55, steel, 0, 0.275, 0, arm1, 8);
    const arm2 = new THREE.Group();
    arm2.position.y = 0.55;
    arm2.rotation.z = 1.5;
    arm1.add(arm2);
    cyl(0.016, 0.016, 0.42, steel, 0, 0.21, 0, arm2, 8);
    const head = new THREE.Group();
    head.position.y = 0.42;
    head.rotation.z = 0.9;
    arm2.add(head);
    mesh(new THREE.ConeGeometry(0.11, 0.16, 16, 1, true), std("#1c2030", 0.7, 0.4), 0, -0.04, 0, head).material.side = THREE.DoubleSide;
    mesh(new THREE.SphereGeometry(0.045, 12, 8), glowMat("#ffe6b0", 3), 0, -0.08, 0, head);
    lampHead = head;
  }

  return { g, frame, dark, steel, lampHead };
}

// ---------- variants ----------
function monitor(paintScreen: ReturnType<typeof liveScreen>, w = 0.78, h = 0.48) {
  const m = new THREE.Group();
  const bezel = std("#0c0d12", 0.3, 0.6);
  box(w + 0.06, h + 0.06, 0.04, bezel, 0, 0, 0, m);
  mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: paintScreen.tex, toneMapped: false }), 0, 0, 0.022, m);
  box(0.05, 0.28, 0.05, bezel, 0, -h / 2 - 0.14, -0.02, m);
  box(0.26, 0.02, 0.18, bezel, 0, -h / 2 - 0.28, 0, m);
  return m;
}

function keyboard(parent: THREE.Object3D, x: number, z: number, accent: string) {
  const keys = canvasTex(128, 40, (c) => {
    c.fillStyle = "#101219";
    c.fillRect(0, 0, 128, 40);
    c.fillStyle = "#2c3142";
    for (let r = 0; r < 4; r++) for (let k = 0; k < 14; k++) c.fillRect(3 + k * 9, 3 + r * 9, 7, 7);
    c.fillStyle = accent;
    c.fillRect(40, 30, 48, 6);
  });
  const kb = mesh(new THREE.BoxGeometry(0.7, 0.03, 0.22), new THREE.MeshStandardMaterial({ map: keys, roughness: 0.7 }), x, TOP_Y + 0.055, z, parent);
  return kb;
}

function chair(parent: THREE.Object3D, z: number) {
  const rubber = std("#0c0d12", 0, 0.9);
  const metal = std("#9aa3b8", 1, 0.25);
  const c = new THREE.Group();
  c.position.set(0, 0, z);
  cyl(0.3, 0.3, 0.08, rubber, 0, 0.58, 0, c);
  box(0.55, 0.6, 0.07, rubber, 0, 0.95, 0.3, c);
  cyl(0.04, 0.04, 0.52, metal, 0, 0.3, 0, c, 8);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(0.32, 0.03, 0.04, metal, Math.cos(a) * 0.16, 0.05, Math.sin(a) * 0.16, c);
    leg.rotation.y = -a;
  }
  parent.add(c);
}

export function makeWorkbench(kind: BenchKind, accent = "#a78bfa"): Bench {
  const updates: Array<(t: number) => void> = []; // motion: every frame
  const screenDraws: Array<(t: number) => void> = []; // canvas screens: ~4 times a second

  if (kind === "review") {
    // Props only: they sit on the Review Bay counter (the caller places the group at counter height).
    const g = new THREE.Group();
    const tray = std("#3a4258", 0.85, 0.3);
    const paper = std("#e9e4d6", 0, 0.9);
    for (let i = 0; i < 3; i++) {
      const y = i * 0.12;
      box(0.5, 0.02, 0.36, tray, -1.3, y + 0.01, 0, g);
      box(0.5, 0.08, 0.02, tray, -1.3, y + 0.05, 0.17, g);
      for (let k = 0; k < 3 - i; k++) box(0.42, 0.006, 0.3, paper, -1.3, y + 0.03 + k * 0.008, 0, g);
    }
    // stamp
    cyl(0.07, 0.08, 0.05, std(accent, 0.3, 0.5), -0.7, 0.025, 0.05, g);
    cyl(0.025, 0.025, 0.12, std("#3a2a1a", 0, 0.8), -0.7, 0.11, 0.05, g, 8);
    mesh(new THREE.SphereGeometry(0.05, 12, 8), std("#3a2a1a", 0, 0.8), -0.7, 0.19, 0.05, g);
    // clipboard with a checklist
    const list = canvasTex(64, 90, (c) => {
      c.fillStyle = "#f3efe2";
      c.fillRect(0, 0, 64, 90);
      for (let i = 0; i < 6; i++) {
        c.strokeStyle = "#555";
        c.strokeRect(6, 10 + i * 13, 7, 7);
        c.fillStyle = "#888";
        c.fillRect(18, 12 + i * 13, 36, 3);
        if (i < 3) { c.strokeStyle = "#16a34a"; c.lineWidth = 2; c.beginPath(); c.moveTo(7, 14 + i * 13); c.lineTo(9, 17 + i * 13); c.lineTo(13, 10 + i * 13); c.stroke(); c.lineWidth = 1; }
      }
    });
    const board = box(0.3, 0.012, 0.42, std("#6b4a2e", 0, 0.8), -0.2, 0.006, 0.02, g);
    board.rotation.y = 0.25;
    const sheet = mesh(new THREE.PlaneGeometry(0.26, 0.36), new THREE.MeshStandardMaterial({ map: list, roughness: 0.9 }), -0.2, 0.014, 0.03, g);
    sheet.rotation.set(-Math.PI / 2, 0, 0.25);
    return { group: g, update: () => {} };
  }

  const { g, steel, dark } = baseBench(accent, { drawers: kind !== "fabricate" });

  if (kind === "code") {
    for (let i = 0; i < 3; i++) {
      const sc = liveScreen(256, 160, codePaint(i === 1 ? accent : "#4ade80"));
      screenDraws.push(sc.draw);
      const m = monitor(sc);
      const x = (i - 1) * 0.86;
      m.position.set(x, TOP_Y + 0.6, -0.22);
      m.rotation.y = -x * 0.3;
      g.add(m);
    }
    keyboard(g, 0, 0.22, accent);
    mesh(new THREE.CapsuleGeometry(0.03, 0.05, 4, 8), std("#101219", 0.3, 0.5), 0.55, TOP_Y + 0.07, 0.24, g).rotation.x = Math.PI / 2;
    // mug
    cyl(0.05, 0.045, 0.11, std("#e7e2d6", 0.1, 0.5), -0.9, TOP_Y + 0.095, 0.25, g, 14);
    mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 12), std("#e7e2d6", 0.1, 0.5), -0.85, TOP_Y + 0.1, 0.25, g).rotation.y = Math.PI / 2;
    chair(g, 1.15);
  }

  if (kind === "research") {
    const bookCols = ["#7c2d12", "#1e3a8a", "#14532d", "#581c87", "#854d0e"];
    let x = -1.1;
    for (let i = 0; i < 7; i++) {
      const w = 0.06 + Math.random() * 0.05, h = 0.26 + Math.random() * 0.14;
      const b = box(w, h, 0.2, std(bookCols[i % bookCols.length], 0, 0.8), x, TOP_Y + 0.04 + h / 2, -0.3, g);
      if (i === 6) b.rotation.z = 0.35;
      x += w + 0.01;
    }
    // stack lying flat
    for (let i = 0; i < 3; i++) box(0.3, 0.05, 0.22, std(bookCols[(i + 2) % 5], 0, 0.8), -0.95, TOP_Y + 0.065 + i * 0.05, 0.22, g);
    // holo tablet with a live chart
    const chart = liveScreen(160, 100, (c, t) => {
      c.fillStyle = "rgba(4,20,30,1)";
      c.fillRect(0, 0, 160, 100);
      c.strokeStyle = "#164e63";
      for (let y = 20; y < 100; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(160, y); c.stroke(); }
      c.fillStyle = "#22d3ee";
      for (let i = 0; i < 8; i++) {
        const h = 20 + 55 * (0.5 + 0.5 * Math.sin(t * 0.8 + i * 0.9));
        c.fillRect(10 + i * 18, 95 - h, 11, h);
      }
    });
    screenDraws.push(chart.draw);
    const tab = new THREE.Group();
    tab.position.set(0.15, TOP_Y + 0.07, 0.05);
    tab.rotation.x = -1.1;
    g.add(tab);
    box(0.5, 0.33, 0.025, dark, 0, 0, 0, tab);
    mesh(new THREE.PlaneGeometry(0.46, 0.29), new THREE.MeshBasicMaterial({ map: chart.tex, toneMapped: false }), 0, 0, 0.014, tab);
    // floating holo panel above it
    const holo = mesh(new THREE.PlaneGeometry(0.6, 0.36), new THREE.MeshBasicMaterial({ map: chart.tex, transparent: true, opacity: 0.45, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }), 0.15, TOP_Y + 0.62, -0.05, g);
    holo.castShadow = false;
    updates.push((t) => { holo.position.y = TOP_Y + 0.62 + Math.sin(t * 1.5) * 0.03; });
    // magnifier lamp
    cyl(0.1, 0.12, 0.04, steel, 0.95, TOP_Y + 0.06, 0.2, g);
    cyl(0.015, 0.015, 0.35, steel, 0.95, TOP_Y + 0.25, 0.2, g, 8);
    const lens = mesh(new THREE.TorusGeometry(0.1, 0.018, 8, 24), steel, 0.95, TOP_Y + 0.42, 0.28, g);
    lens.rotation.x = -0.6;
    mesh(new THREE.CircleGeometry(0.09, 24), new THREE.MeshStandardMaterial({ color: "#bfe8ff", transparent: true, opacity: 0.35, metalness: 0, roughness: 0.05 }), 0.95, TOP_Y + 0.42, 0.28, g).rotation.x = -0.6;
    // file boxes on the lower shelf
    for (let i = 0; i < 3; i++) box(0.38, 0.28, 0.5, std(["#d6c7a1", "#c2b48f", "#b8a880"][i], 0, 0.9), -1.05 + i * 0.45, 0.43, 0.05, g);
  }

  if (kind === "fabricate") {
    // desktop 3D printer
    const pr = new THREE.Group();
    pr.position.set(-0.45, TOP_Y + 0.04, -0.05);
    g.add(pr);
    const frameMat = std("#1c2030", 0.8, 0.35);
    for (const x of [-0.4, 0.4]) for (const z of [-0.35, 0.35]) box(0.05, 0.85, 0.05, frameMat, x, 0.43, z, pr);
    for (const z of [-0.35, 0.35]) box(0.85, 0.05, 0.05, frameMat, 0, 0.85, z, pr);
    box(0.85, 0.06, 0.75, frameMat, 0, 0.03, 0, pr);
    box(0.62, 0.02, 0.55, glowMat(accent, 0.9), 0, 0.08, 0, pr);
    const gantry = new THREE.Group();
    pr.add(gantry);
    box(0.8, 0.04, 0.05, steel, 0, 0, 0, gantry);
    const headG = new THREE.Group();
    gantry.add(headG);
    box(0.1, 0.1, 0.1, std("#e2e8f0", 0.4, 0.4), 0, -0.02, 0, headG);
    mesh(new THREE.ConeGeometry(0.025, 0.06, 8), glowMat("#ffb347", 3), 0, -0.1, 0, headG).rotation.x = Math.PI;
    // the thing being printed: grows and shrinks
    const part = mesh(new THREE.TorusKnotGeometry(0.09, 0.03, 48, 6), std(accent, 0.3, 0.4), 0, 0.2, 0, pr);
    updates.push((t) => {
      gantry.position.set(0, 0.42 + Math.sin(t * 0.7) * 0.08, Math.sin(t * 1.9) * 0.2);
      headG.position.x = Math.sin(t * 2.6) * 0.25;
      part.scale.setScalar(0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t * 0.35)));
      part.rotation.y = t * 0.4;
    });
    // filament spool on the side
    const spool = mesh(new THREE.TorusGeometry(0.13, 0.06, 10, 28), std(accent, 0.2, 0.6), 0.45, TOP_Y + 0.25, -0.1, g);
    spool.rotation.y = Math.PI / 2;
    cyl(0.03, 0.03, 0.3, steel, 0.45, TOP_Y + 0.15, -0.1, g, 8);
    updates.push((t) => { spool.rotation.x = t * 0.5; });
    // printed parts tray
    box(0.5, 0.04, 0.35, dark, 1.0, TOP_Y + 0.06, 0.2, g);
    for (let i = 0; i < 4; i++) mesh(new THREE.OctahedronGeometry(0.05), std(i % 2 ? accent : "#e2e8f0", 0.4, 0.4), 0.85 + (i % 2) * 0.2, TOP_Y + 0.12, 0.12 + Math.floor(i / 2) * 0.15, g);
  }

  if (kind === "write") {
    const sc = liveScreen(256, 160, codePaint("#fbbf24"));
    screenDraws.push(sc.draw);
    const m = monitor(sc, 0.7, 0.44);
    m.position.set(-0.55, TOP_Y + 0.58, -0.25);
    g.add(m);
    keyboard(g, -0.55, 0.2, accent);
    // radio rig with dials
    const rig = new THREE.Group();
    rig.position.set(0.5, TOP_Y + 0.04, -0.2);
    g.add(rig);
    box(0.7, 0.32, 0.4, std("#2a2f40", 0.7, 0.4), 0, 0.16, 0, rig);
    const dialMat = std("#c9ced8", 1, 0.3);
    const needles: THREE.Object3D[] = [];
    for (let i = 0; i < 3; i++) {
      const d = cyl(0.05, 0.05, 0.03, dialMat, -0.22 + i * 0.16, 0.18, 0.21, rig, 14);
      d.rotation.x = Math.PI / 2;
      const n = box(0.006, 0.04, 0.005, glowMat("#fbbf24", 2), -0.22 + i * 0.16, 0.18, 0.23, rig);
      needles.push(n);
    }
    box(0.2, 0.06, 0.01, glowMat(accent, 2), 0.22, 0.24, 0.205, rig);
    cyl(0.01, 0.01, 0.5, steel, 0.3, 0.55, -0.1, rig, 6);
    updates.push((t) => needles.forEach((n, i) => { n.rotation.z = Math.sin(t * (1 + i * 0.7) + i) * 1.2; }));
    // headset resting on the bench
    const band = mesh(new THREE.TorusGeometry(0.11, 0.015, 6, 20, Math.PI), std("#101219", 0.3, 0.5), 0.5, TOP_Y + 0.06, 0.3, g);
    band.rotation.x = -Math.PI / 2;
    for (const x of [0.39, 0.61]) cyl(0.05, 0.05, 0.04, std("#101219", 0.3, 0.5), x, TOP_Y + 0.06, 0.3, g, 12);
    // papers
    const paper = std("#e9e4d6", 0, 0.9);
    for (let i = 0; i < 4; i++) {
      const p = box(0.24, 0.004, 0.32, paper, 1.05 + i * 0.02, TOP_Y + 0.045 + i * 0.005, 0.15, g);
      p.rotation.y = (i - 1.5) * 0.12;
    }
    chair(g, 1.15);
  }

  if (kind === "test") {
    // oscilloscope with a live waveform
    const wave = liveScreen(200, 120, (c, t) => {
      c.fillStyle = "#03100a";
      c.fillRect(0, 0, 200, 120);
      c.strokeStyle = "#0b3b22";
      for (let x = 0; x <= 200; x += 25) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 120); c.stroke(); }
      for (let y = 0; y <= 120; y += 20) { c.beginPath(); c.moveTo(0, y); c.lineTo(200, y); c.stroke(); }
      c.strokeStyle = "#4ade80";
      c.lineWidth = 2;
      c.beginPath();
      for (let x = 0; x <= 200; x += 2) {
        const y = 60 + Math.sin(x * 0.08 + t * 4) * 28 * Math.sin(t * 0.7 + 1) + Math.sin(x * 0.31 + t * 9) * 6;
        if (x === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
      c.lineWidth = 1;
    });
    screenDraws.push(wave.draw);
    const scope = new THREE.Group();
    scope.position.set(-0.6, TOP_Y + 0.04, -0.15);
    g.add(scope);
    box(0.8, 0.5, 0.5, std("#2a2f40", 0.7, 0.4), 0, 0.25, 0, scope);
    mesh(new THREE.PlaneGeometry(0.46, 0.3), new THREE.MeshBasicMaterial({ map: wave.tex, toneMapped: false }), -0.1, 0.28, 0.252, scope);
    for (let i = 0; i < 4; i++) {
      const k = cyl(0.03, 0.03, 0.03, std("#c9ced8", 1, 0.3), 0.27, 0.4 - i * 0.09, 0.26, scope, 12);
      k.rotation.x = Math.PI / 2;
    }
    // probe cables to a circuit board
    const boardM = box(0.4, 0.02, 0.3, std("#14532d", 0.2, 0.6), 0.35, TOP_Y + 0.05, 0.25, g);
    for (let i = 0; i < 6; i++) box(0.05, 0.03, 0.04, std("#111", 0.2, 0.6), 0.22 + (i % 3) * 0.12, TOP_Y + 0.075, 0.18 + Math.floor(i / 3) * 0.12, g);
    void boardM;
    const cableCols = [accent, "#f87171"];
    cableCols.forEach((col, i) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3 + i * 0.05, TOP_Y + 0.2, 0.11),
        new THREE.Vector3(-0.1, TOP_Y + 0.08, 0.35 + i * 0.05),
        new THREE.Vector3(0.15, TOP_Y + 0.12, 0.38),
        new THREE.Vector3(0.28 + i * 0.12, TOP_Y + 0.08, 0.24),
      ]);
      mesh(new THREE.TubeGeometry(curve, 24, 0.012, 6, false), std(col, 0.2, 0.5), 0, 0, 0, g);
    });
    // parts bins on the shelf
    const binCols = ["#f87171", "#fbbf24", "#38bdf8", "#4ade80", accent, "#e2e8f0"];
    for (let i = 0; i < 6; i++) {
      const x = -1.15 + (i % 3) * 0.28, z = -0.3 + Math.floor(i / 3) * 0.0;
      box(0.24, 0.12, 0.3, std("#3a4258", 0.6, 0.4), x, TOP_Y + 0.75 + Math.floor(i / 3) * 0.16, -0.48, g);
      box(0.18, 0.03, 0.2, std(binCols[i], 0.3, 0.6), x, TOP_Y + 0.8 + Math.floor(i / 3) * 0.16, -0.46, g);
      void z;
    }
    // multimeter
    box(0.14, 0.04, 0.24, std("#fbbf24", 0.2, 0.6), 1.05, TOP_Y + 0.06, 0.25, g);
    box(0.1, 0.005, 0.07, glowMat("#a3e635", 1.5), 1.05, TOP_Y + 0.083, 0.2, g);
  }

  let lastDraw = -1;
  return {
    group: g,
    update(t) {
      for (const u of updates) u(t);
      if (t - lastDraw >= 0.25 || t < lastDraw) {
        lastDraw = t;
        for (const d of screenDraws) d(t);
      }
    },
  };
}
