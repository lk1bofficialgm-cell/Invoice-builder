// The Command Base as a small space station: deep space outside, a round deck,
// curved windows, a wall of live agent screens and a holo status display.

import * as THREE from "three";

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
  const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.55, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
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
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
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
    new THREE.MeshStandardMaterial({ color: 0x1b1046, emissive: 0x2a0f5a, emissiveIntensity: 0.6, roughness: 0.9 }),
  );
  planet.position.set(-70, -22, -115);
  scene.add(planet);
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(41, 48, 32),
    new THREE.MeshBasicMaterial({ color: 0x9a6bff, transparent: true, opacity: 0.18, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  glow.position.copy(planet.position);
  scene.add(glow);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(46, 60, 96),
    new THREE.MeshBasicMaterial({ color: 0xc9a8ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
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
  const deck = new THREE.Mesh(new THREE.CircleGeometry(R, 72), new THREE.MeshStandardMaterial({ map: floorMap, metalness: 0.75, roughness: 0.36 }));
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

  // Curved window wall along the back half (the front stays open for the camera)
  const segs = 12;
  const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92; // back arc
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x9fc4ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.1, transmission: 0.6, side: THREE.DoubleSide });
  const stripMat = glow(accent, 2.5);
  for (let i = 0; i <= segs; i++) {
    const a = a0 + ((a1 - a0) * i) / segs;
    const x = Math.cos(a) * R, z = Math.sin(a) * R;
    // pillar
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.6), metal);
    p.position.set(x, 3.5, z);
    p.rotation.y = -a + Math.PI / 2;
    p.castShadow = true;
    scene.add(p);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 6, 0.08), stripMat);
    pl.position.set(Math.cos(a) * (R - 0.32), 3.3, Math.sin(a) * (R - 0.32));
    scene.add(pl);
    if (i === segs) break;
    // window pane between this pillar and the next
    const am = a + (a1 - a0) / segs / 2;
    const w = 2 * R * Math.sin((a1 - a0) / segs / 2);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, 6.2), glass);
    pane.position.set(Math.cos(am) * R, 3.6, Math.sin(am) * R);
    pane.rotation.y = -am - Math.PI / 2;
    scene.add(pane);
    // sill and header
    for (const y of [0.35, 6.85]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, y < 1 ? 0.7 : 0.3, 0.5), y < 1 ? metal : trim);
      b.position.set(Math.cos(am) * R, y, Math.sin(am) * R);
      b.rotation.y = -am - Math.PI / 2;
      b.castShadow = y < 1;
      scene.add(b);
    }
  }
  // Overhead ring beam
  const beam = new THREE.Mesh(new THREE.TorusGeometry(R, 0.18, 8, 120, a1 - a0), trim);
  beam.rotation.set(Math.PI / 2, 0, -a1);
  beam.position.y = 7.1;
  scene.add(beam);

  return { radius: R };
}

// ---------- Lobby spotlights over the docking pads ----------
export function lobbyBeams(scene: THREE.Scene, x: number, z: number, accent: number) {
  const beams: THREE.Mesh[] = [];
  for (let i = -1; i <= 1; i++) {
    const cone = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.95, 7, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    cone.position.set(x + i * 1.5, 3.5, z);
    scene.add(cone);
    beams.push(cone);
  }
  return {
    update(t: number) {
      beams.forEach((b, i) => { (b.material as THREE.MeshBasicMaterial).opacity = 0.06 + Math.sin(t * 1.3 + i) * 0.025; });
    },
  };
}

// ---------- Live agent screens ----------
export type ScreenAgent = {
  name: string; emoji: string; role: string; verb: string; station: string; color: string;
  detail: string; log: string[]; memories: number; busy: boolean; ago: string; level: number;
};

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number, maxLines: number) {
  const words = text.split(/\s+/);
  let line = "", lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + " " + words[i] : words[i];
    if (g.measureText(test).width > maxW && line) {
      lines++;
      if (lines === maxLines) { g.fillText(line.replace(/.{1}$/, "…"), x, y); return y + lineH; }
      g.fillText(line, x, y);
      y += lineH;
      line = words[i];
    } else line = test;
  }
  if (line) { g.fillText(line, x, y); y += lineH; }
  return y;
}

/** A holo screen showing one agent's live status. */
export function makeAgentScreen() {
  const W = 640, H = 400;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const group = new THREE.Group();
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.25), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide }));
  group.add(panel);
  const frameMat = new THREE.MeshBasicMaterial({ color: 0x8b5cf6, toneMapped: false });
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

  let last = "";
  function draw(a: ScreenAgent) {
    const key = JSON.stringify(a);
    if (key === last) return;
    last = key;
    frameMat.color.set(a.busy ? a.color : "#34305a");
    g.clearRect(0, 0, W, H);
    // glass background
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "rgba(14,12,40,0.92)");
    bg.addColorStop(1, "rgba(6,6,20,0.92)");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // scanlines
    g.fillStyle = "rgba(255,255,255,0.025)";
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    // header strip in the station color
    g.fillStyle = a.busy ? a.color : "#34305a";
    g.globalAlpha = 0.9;
    g.fillRect(0, 0, W, 8);
    g.globalAlpha = 1;
    // avatar hexagon
    g.save();
    g.translate(66, 82);
    g.beginPath();
    for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU - Math.PI / 2; g.lineTo(Math.cos(t) * 44, Math.sin(t) * 44); }
    g.closePath();
    g.fillStyle = "#151236";
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = a.busy ? a.color : "#4b4775";
    g.stroke();
    g.font = "46px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji'";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(a.emoji, 0, 3);
    g.restore();
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    // name + role
    g.fillStyle = "#ffffff";
    g.font = "700 40px 'Chakra Petch', 'Segoe UI', sans-serif";
    g.fillText(a.name.toUpperCase().slice(0, 18), 126, 72);
    g.fillStyle = "#8983b8";
    g.font = "500 20px 'IBM Plex Sans', 'Segoe UI', sans-serif";
    wrap(g, a.role || "No role yet", 128, 104, 480, 24, 1);
    // status chip
    g.font = "600 20px 'JetBrains Mono', ui-monospace, monospace";
    const chip = `${a.busy ? "●" : "○"} ${a.verb.toUpperCase()}`;
    const cw = g.measureText(chip).width + 28;
    g.fillStyle = a.busy ? a.color + "33" : "#ffffff10";
    g.fillRect(28, 146, cw, 36);
    g.fillStyle = a.busy ? a.color : "#8983b8";
    g.fillText(chip, 42, 171);
    g.fillStyle = "#8983b8";
    g.font = "18px 'JetBrains Mono', ui-monospace, monospace";
    g.fillText(`@ ${a.station}`, 28 + cw + 16, 171);
    // what it's doing
    g.fillStyle = "#e7e5fb";
    g.font = "500 24px 'IBM Plex Sans', 'Segoe UI', sans-serif";
    const y = wrap(g, a.detail || (a.busy ? "Working…" : "Standing by"), 28, 222, W - 56, 30, 2);
    // recent log
    g.font = "17px 'JetBrains Mono', ui-monospace, monospace";
    let ly = Math.max(y + 12, 290);
    for (const line of a.log.slice(0, 3)) {
      g.fillStyle = "#3ff0ff";
      g.fillText("›", 28, ly);
      g.fillStyle = "#aaa5d6";
      wrap(g, line, 48, ly, W - 80, 22, 1);
      ly += 26;
      if (ly > H - 34) break;
    }
    // footer
    g.fillStyle = "#14122b";
    g.fillRect(0, H - 34, W, 34);
    g.fillStyle = "#8983b8";
    g.font = "16px 'JetBrains Mono', ui-monospace, monospace";
    g.fillText(`LV ${a.level}  ·  MEMORIES ${a.memories}`, 28, H - 11);
    g.textAlign = "right";
    g.fillText(`UPDATED ${a.ago.toUpperCase()}`, W - 28, H - 11);
    g.textAlign = "left";
    tex.needsUpdate = true;
  }
  return { group, draw, panel };
}

// ---------- Holo status display over the center ----------
export function makeHoloStatus() {
  const W = 512, H = 256;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 2.1), mat);
  group.add(plane);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.03, 6, 64), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ff0ff).multiplyScalar(2), toneMapped: false }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -1.35;
  group.add(ring);
  let last = "";
  function draw(s: { working: number; total: number; reviews: number }) {
    const key = `${s.working}/${s.total}/${s.reviews}`;
    if (key === last) return;
    last = key;
    g.clearRect(0, 0, W, H);
    g.textAlign = "center";
    g.fillStyle = "#3ff0ff";
    g.font = "600 22px 'JetBrains Mono', ui-monospace, monospace";
    g.fillText("STATION STATUS", W / 2, 40);
    g.font = "700 92px 'Chakra Petch', 'Segoe UI', sans-serif";
    g.fillStyle = "#ffffff";
    g.fillText(`${s.working}/${s.total}`, W / 2 - 110, 150);
    g.fillStyle = s.reviews ? "#ffb020" : "#8983b8";
    g.fillText(String(s.reviews), W / 2 + 140, 150);
    g.font = "600 20px 'JetBrains Mono', ui-monospace, monospace";
    g.fillStyle = "#aaa5d6";
    g.fillText("AGENTS WORKING", W / 2 - 110, 190);
    g.fillText("REVIEWS WAITING", W / 2 + 140, 190);
    tex.needsUpdate = true;
  }
  return {
    group, draw,
    update(t: number, camera: THREE.Camera) {
      plane.lookAt(camera.position.x, plane.getWorldPosition(new THREE.Vector3()).y, camera.position.z);
      ring.rotation.z = t * 0.6;
      mat.opacity = 0.85 + Math.sin(t * 3) * 0.08;
    },
  };
}
