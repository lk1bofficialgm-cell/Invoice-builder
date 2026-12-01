// The Command Base as a small space station: deep space outside, a round deck,
// curved windows, a wall of live agent screens and a holo status display.

import * as THREE from "three";
import { fontBody, fontDisplay, fontMono } from "./lab-fonts";
import { DEFAULT_QUALITY, INK, MUTED, SOFT, fit, letterSpacing, makeCanvas, picture, screenBackdrop, wrapLines, type ScreenQuality } from "./lab-screens";

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- Space outside the windows ----------
export function buildSpace(scene: THREE.Scene) {
  scene.background = new THREE.Color(0x03030c);

  // Stars on a big sphere, a few bright ones
  const n = 2400;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const u = Math.random(), v = Math.random();
    const th = TAU * u, ph = Math.acos(2 * v - 1);
    const r = 140;
    pos.set([r * Math.sin(ph) * Math.cos(th), Math.abs(r * Math.cos(ph)) * 0.9 - 10, r * Math.sin(ph) * Math.sin(th)], i * 3);
    const c = new THREE.Color().setHSL(rand(0.55, 0.75), rand(0.2, 0.6), rand(0.65, 1));
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false }));
  scene.add(stars);

  // Nebula haze: big soft sprites
  const neb = (hex: string, x: number, y: number, z: number, s: number) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const x2 = c.getContext("2d")!;
    const gr = x2.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, hex + "88");
    gr.addColorStop(0.4, hex + "33");
    gr.addColorStop(1, hex + "00");
    x2.fillStyle = gr;
    x2.fillRect(0, 0, 256, 256);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55, fog: false }));
    sp.position.set(x, y, z);
    sp.scale.setScalar(s);
    scene.add(sp);
  };
  neb("#8b5cf6", -55, 25, -110, 120);
  neb("#ff3fb4", 40, 10, -120, 90);
  neb("#3ff0ff", 75, 35, -80, 70);

  // A planet with a glowing rim
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(38, 48, 32),
    new THREE.MeshStandardMaterial({ color: 0x1b1046, emissive: 0x2a0f5a, emissiveIntensity: 0.6, roughness: 0.9, fog: false }),
  );
  planet.position.set(-70, -22, -115);
  scene.add(planet);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(41, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0x9a6bff, transparent: true, opacity: 0.18, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  glow.position.copy(planet.position);
  scene.add(glow);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(46, 60, 96),
    new THREE.MeshBasicMaterial({ color: 0xc9a8ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, fog: false }),
  );
  ring.position.copy(planet.position);
  ring.rotation.set(1.25, 0.2, 0.3);
  scene.add(ring);

  return {
    update(t: number) {
      stars.rotation.y = t * 0.004;
      planet.rotation.y = t * 0.01;
    },
  };
}

// ---------- The station shell: round deck, rim lights, curved windows ----------
export function buildShell(scene: THREE.Scene, floorMap: THREE.Texture, accent: number) {
  const R = 19;
  const metal = new THREE.MeshStandardMaterial({ color: 0x1a1d33, metalness: 0.85, roughness: 0.32 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x3a4066, metalness: 0.9, roughness: 0.25 });
  const glow = (hex: number, i = 2) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, toneMapped: false });

  // Deck
  floorMap.repeat.set(10, 10);
  const deck = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.MeshStandardMaterial({ map: floorMap, metalness: 0.55, roughness: 0.45 }));
  deck.rotation.x = -Math.PI / 2;
  deck.receiveShadow = true;
  scene.add(deck);
  // Deck edge + underside
  const edge = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.3, R - 1.5, 1.6, 72, 1, true), new THREE.MeshStandardMaterial({ color: 0x0d0f20, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide }));
  edge.position.y = -0.8;
  scene.add(edge);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.1, 0.06, 8, 160), glow(accent, 3));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.04;
  scene.add(rim);
  // Inner ring lights on the floor
  for (const r of [6.5, 13.5]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.04, r + 0.04, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff0ff).multiplyScalar(0.7), transparent: true, opacity: 0.35, toneMapped: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    scene.add(ring);
  }

  // Curved window wall along the back half (the front stays open for the camera).
  // Pillars, light strips, panes, sills and headers are one draw call each.
  const segs = 12;
  const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92; // back arc
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc4ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.1, transmission: 0.6, side: THREE.DoubleSide });
  const w = 2 * R * Math.sin((a1 - a0) / segs / 2);
  const pillars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 7, 0.6), metal, segs + 1);
  const strips = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 6, 0.08), glow(accent, 2.5), segs + 1);
  const panes = new THREE.InstancedMesh(new THREE.PlaneGeometry(w, 6.2), glass, segs);
  const sills = new THREE.InstancedMesh(new THREE.BoxGeometry(w, 0.7, 0.5), metal, segs);
  const headers = new THREE.InstancedMesh(new THREE.BoxGeometry(w, 0.3, 0.5), trim, segs);
  const o = new THREE.Object3D();
  const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, ry: number) => {
    o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  };
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    put(pillars, i, Math.cos(a) * R, 3.5, Math.sin(a) * R, -a + Math.PI / 2);
    put(strips, i, Math.cos(a) * (R - 0.32), 3.3, Math.sin(a) * (R - 0.32), 0);
    if (i === segs) break;
    const am = a + (a1 - a0) / segs / 2;
    const x = Math.cos(am) * R, z = Math.sin(am) * R, ry = -am - Math.PI / 2;
    put(panes, i, x, 3.6, z, ry);
    put(sills, i, x, 0.35, z, ry);
    put(headers, i, x, 6.85, z, ry);
  }
  pillars.castShadow = true;
  sills.castShadow = true;
  scene.add(pillars, strips, panes, sills, headers);
  // Overhead ring beam
  const beam = new THREE.Mesh(new THREE.TorusGeometry(R, 0.18, 8, 120, a1 - a0), trim);
  beam.rotation.set(Math.PI / 2, 0, -a1);
  beam.position.y = 7.1;
  scene.add(beam);

  return { radius: R };
}

// ---------- Light and air ----------
/** A soft round glow (bright centre fading to nothing), for floor lights and dust. */
export function glowTexture(size = 128, inner = 0.0) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(size / 2, size / 2, (size / 2) * inner, size / 2, size / 2, size / 2);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,0.42)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/** A strip of light that fades out along its length (bright at v = 0, gone at v = 1). */
export function fadeTexture(w = 8, h = 128) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, "rgba(255,255,255,0)");
  gr.addColorStop(1, "rgba(255,255,255,1)");
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  return new THREE.CanvasTexture(c);
}

/** Slow dust drifting through the light. One draw call. */
export function buildDust(scene: THREE.Scene, count: number, sprite: THREE.Texture) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * TAU, r = 2 + Math.sqrt(Math.random()) * 16;
    pos.set([Math.cos(a) * r, rand(0.4, 7.5), Math.sin(a) * r], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(geo, new THREE.PointsMaterial({
    size: 0.13, map: sprite, color: 0xbfd0ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  }));
  scene.add(dust);
  return {
    update(t: number) {
      dust.rotation.y = t * 0.012;
      dust.position.y = Math.sin(t * 0.21) * 0.25;
    },
  };
}

// ---------- Holo map over the command table ----------
/** A small live map of the station: one marker per room (bright when busy) and a dot for every agent. */
export function makeHoloMap(rooms: { color: string; angle: number }[], ringRadius: number, fade: THREE.Texture) {
  const R = 1.5; // the rooms' ring, on the map
  const S = R / ringRadius;
  const group = new THREE.Group();
  const basic = (color: THREE.ColorRepresentation, opacity = 1) =>
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false, side: THREE.DoubleSide });

  // light rising from the projector to the map
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.25, 0.16, 1.0, 40, 1, true), basic(0x3ff0ff, 0.2));
  (cone.material as THREE.MeshBasicMaterial).map = fade;
  cone.position.y = -0.5;
  group.add(cone);

  const flat = (m: THREE.Mesh) => { m.rotation.x = -Math.PI / 2; group.add(m); return m; };
  flat(new THREE.Mesh(new THREE.RingGeometry(R + 0.2, R + 0.23, 80), basic(0x3ff0ff, 0.9)));
  flat(new THREE.Mesh(new THREE.RingGeometry(R - 0.36, R - 0.35, 80), basic(0x8b5cf6, 0.7)));
  flat(new THREE.Mesh(new THREE.RingGeometry(0.42, 0.44, 48), basic(0x3ff0ff, 0.8)));
  flat(new THREE.Mesh(new THREE.CircleGeometry(R + 0.2, 64), basic(0x1b4fd8, 0.09)));
  const sweep = flat(new THREE.Mesh(new THREE.RingGeometry(0.97, 1, 64), basic(0x3ff0ff, 0.5)));

  // rooms: a hexagon each, and a beam that rises when the room is busy
  const hex = new THREE.CylinderGeometry(0.2, 0.2, 0.03, 6);
  const beamGeo = new THREE.PlaneGeometry(0.1, 0.9);
  beamGeo.translate(0, 0.45, 0);
  const nodes = rooms.map((r) => {
    const a = (r.angle * Math.PI) / 180;
    const col = new THREE.Color(r.color);
    const node = new THREE.Mesh(hex, basic(col, 0.5));
    node.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
    group.add(node);
    const spoke = new THREE.Mesh(new THREE.PlaneGeometry(0.02, R - 0.7), basic(col, 0.3));
    spoke.rotation.set(-Math.PI / 2, 0, -a + Math.PI / 2);
    spoke.position.set(Math.cos(a) * (R + 0.45) * 0.5, 0, Math.sin(a) * (R + 0.45) * 0.5);
    group.add(spoke);
    const beam = new THREE.Mesh(beamGeo, basic(col, 0));
    (beam.material as THREE.MeshBasicMaterial).map = fade;
    beam.position.copy(node.position);
    group.add(beam);
    return { node, beam, spoke, busy: false, level: 0 };
  });

  // a slowly turning core
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.27, 1), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, wireframe: true, transparent: true, opacity: 0.85, toneMapped: false, fog: false }));
  core.position.y = 0.5;
  group.add(core);

  // agents: a pool of dots
  const dotGeo = new THREE.SphereGeometry(0.06, 10, 8);
  const dots: THREE.Mesh[] = [];
  function dot(i: number) {
    while (dots.length <= i) {
      const d = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }));
      d.visible = false;
      group.add(d);
      dots.push(d);
    }
    return dots[i];
  }

  return {
    group,
    radius: R + 0.25,
    setBusy(busy: boolean[]) { nodes.forEach((n, i) => { n.busy = !!busy[i]; }); },
    /** Call once a frame with where every agent is on the deck. */
    setAgents(list: { x: number; z: number; color: THREE.ColorRepresentation }[]) {
      list.forEach((a, i) => {
        const d = dot(i);
        d.visible = true;
        d.position.set(a.x * S, 0.07, a.z * S);
        (d.material as THREE.MeshBasicMaterial).color.set(a.color);
      });
      for (let i = list.length; i < dots.length; i++) dots[i].visible = false;
    },
    update(t: number, dt: number, camera: THREE.Camera, still = false) {
      for (const n of nodes) {
        n.level += ((n.busy ? 1 : 0) - n.level) * Math.min(1, dt * 4);
        (n.node.material as THREE.MeshBasicMaterial).opacity = 0.35 + n.level * 0.65;
        (n.beam.material as THREE.MeshBasicMaterial).opacity = n.level * (still ? 0.7 : 0.6 + Math.sin(t * 3 + n.node.position.x * 5) * 0.15);
        n.beam.rotation.y = Math.atan2(camera.position.x - n.beam.position.x, camera.position.z - n.beam.position.z);
      }
      if (still) { sweep.visible = false; return; }
      core.rotation.set(t * 0.3, t * 0.5, 0);
      const k = (t * 0.35) % 1;
      sweep.scale.setScalar(0.3 + k * (R + 0.2));
      (sweep.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    },
  };
}

// ---------- Live agent screens ----------
export type ScreenAgent = {
  name: string; emoji: string; role: string; verb: string; station: string; color: string;
  detail: string; log: string[]; memories: number; busy: boolean; ago: string; level: number;
  /** Crew badge picture (public/ui/crew), if this agent has one. */
  badge?: string;
};

/** A holo screen showing one agent's live status. */
export function makeAgentScreen(q: ScreenQuality = DEFAULT_QUALITY) {
  const W = 640, H = 400;
  const { g, tex, begin } = makeCanvas(W, H, q);
  const group = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.25), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }));
  group.add(panel);
  const frameMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, toneMapped: false, fog: false });
  const frame = new THREE.Mesh(new THREE.PlaneGeometry(3.72, 2.37), frameMat);
  frame.position.z = -0.01;
  group.add(frame);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.35), new THREE.MeshBasicMaterial({ color: 0x07071a, side: THREE.BackSide }));
  back.position.z = -0.02;
  group.add(back);
  // little projector arm under the screen
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.4, 6), new THREE.MeshStandardMaterial({ color: 0x3a4066, metalness: 0.9, roughness: 0.3 }));
  stem.position.y = -1.85;
  group.add(stem);

  let last: ScreenAgent | null = null;
  let lastKey = "";
  function paint(a: ScreenAgent) {
    const tint = a.busy ? a.color : "#4b4775";
    frameMat.color.set(a.busy ? a.color : "#34305a");
    begin();
    screenBackdrop(g, W, H, tint, 8);
    // badge (or emoji) in a hexagon
    g.save();
    g.translate(70, 86);
    g.beginPath();
    for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU - Math.PI / 2; g.lineTo(Math.cos(t) * 46, Math.sin(t) * 46); }
    g.closePath();
    g.fillStyle = "#151236";
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = tint;
    g.stroke();
    const img = a.badge ? picture(a.badge, () => { if (last === a) paint(a); }) : null;
    if (img) {
      g.save(); g.clip(); g.drawImage(img, -44, -44, 88, 88); g.restore();
    } else {
      g.font = "46px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji'";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#fff";
      g.fillText(a.emoji, 0, 3);
    }
    g.restore();
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    // name + level + role
    g.fillStyle = INK;
    g.font = fontDisplay(54, 800);
    const name = fit(g, a.name.toUpperCase(), 350);
    g.fillText(name, 132, 84);
    const nw = g.measureText(name).width;
    g.font = fontMono(17, 600);
    letterSpacing(g, 1.5);
    g.fillStyle = tint;
    g.fillText(`LV ${a.level}`, 132 + nw + 16, 84);
    letterSpacing(g, 0);
    g.fillStyle = SOFT;
    g.font = fontBody(21, 500);
    g.fillText(fit(g, a.role || "No role yet", W - 132 - 30), 133, 116);
    // status chip + where
    g.font = fontMono(18, 600);
    letterSpacing(g, 1.5);
    const chip = a.verb.toUpperCase();
    const cw = g.measureText(chip).width + 52;
    g.fillStyle = a.busy ? a.color + "33" : "#ffffff12";
    g.fillRect(30, 150, cw, 38);
    g.fillStyle = a.busy ? a.color : MUTED;
    g.beginPath(); g.arc(48, 169, 6, 0, TAU);
    if (a.busy) g.fill(); else { g.lineWidth = 2; g.strokeStyle = MUTED; g.stroke(); }
    g.fillText(chip, 64, 176);
    g.fillStyle = MUTED;
    g.font = fontMono(15, 500);
    g.fillText(fit(g, a.station.toUpperCase(), W - 30 - (30 + cw + 16)), 30 + cw + 16, 175);
    letterSpacing(g, 0);
    // what it's doing
    g.fillStyle = INK;
    g.font = fontBody(25, 500);
    const lines = wrapLines(g, a.detail || (a.busy ? "Working…" : "Standing by"), W - 60, 2);
    lines.forEach((l, i) => g.fillText(l, 30, 226 + i * 32));
    // recent log
    let ly = Math.max(226 + lines.length * 32 + 10, 292);
    g.font = fontBody(18, 400);
    for (const line of a.log.slice(0, 3)) {
      if (ly > H - 44) break;
      g.fillStyle = tint;
      g.fillRect(30, ly - 7, 8, 2);
      g.fillStyle = SOFT;
      g.fillText(fit(g, line, W - 80), 48, ly);
      ly += 26;
    }
    // footer
    g.fillStyle = "rgba(255,255,255,0.05)";
    g.fillRect(0, H - 36, W, 36);
    g.fillStyle = MUTED;
    g.font = fontMono(14, 500);
    letterSpacing(g, 1.5);
    g.fillText(`MEMORIES ${a.memories}`, 46, H - 13);
    g.textAlign = "right";
    g.fillText(`UPDATED ${a.ago.toUpperCase()}`, W - 46, H - 13);
    g.textAlign = "left";
    letterSpacing(g, 0);
    tex.needsUpdate = true;
  }
  function draw(a: ScreenAgent) {
    const key = JSON.stringify(a);
    if (key === lastKey) return;
    lastKey = key; last = a;
    paint(a);
  }
  return { group, draw, panel, redraw: () => { if (last) paint(last); } };
}

// ---------- Holo status display ----------
export function makeHoloStatus(q: ScreenQuality = DEFAULT_QUALITY) {
  const W = 512, H = 256;
  const { g, tex, begin } = makeCanvas(W, H, q);
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), mat);
  group.add(plane);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.03, 6, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff0ff).multiplyScalar(2), toneMapped: false, fog: false }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.35;
  group.add(ring);
  type Status = { working: number; total: number; reviews: number };
  let last: Status | null = null;
  let lastKey = "";
  const at = new THREE.Vector3();
  function paint(s: Status) {
    begin();
    g.textAlign = "center";
    g.fillStyle = "#3ff0ff";
    g.font = fontMono(19, 600);
    letterSpacing(g, 3);
    g.fillText("STATION STATUS", W / 2, 40);
    letterSpacing(g, 0);
    g.font = fontDisplay(112, 800);
    g.fillStyle = "#ffffff";
    g.fillText(`${s.working}/${s.total}`, W / 2 - 118, 156);
    g.fillStyle = s.reviews ? "#ffb020" : "#8983b8";
    g.fillText(String(s.reviews), W / 2 + 132, 156);
    g.font = fontMono(15, 600);
    letterSpacing(g, 1.5);
    g.fillStyle = "#c4bff0";
    g.fillText("AGENTS WORKING", W / 2 - 118, 194);
    g.fillText("REVIEWS WAITING", W / 2 + 132, 194);
    letterSpacing(g, 0);
    tex.needsUpdate = true;
  }
  return {
    group, plane,
    draw(s: Status) {
      const key = `${s.working}/${s.total}/${s.reviews}`;
      if (key === lastKey) return;
      lastKey = key; last = s;
      paint(s);
    },
    redraw() { if (last) paint(last); },
    /** Keep facing the camera; `still` skips the idle shimmer (reduced motion). */
    update(t: number, camera: THREE.Camera, still = false) {
      plane.getWorldPosition(at);
      plane.lookAt(camera.position.x, at.y, camera.position.z);
      if (still) return;
      ring.rotation.z = t * 0.6;
      mat.opacity = 0.9 + Math.sin(t * 3) * 0.06;
    },
  };
}
