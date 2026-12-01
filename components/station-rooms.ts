// 3D rooms of the station. Each builder fills a room group whose local +z
// points at the station center (where robots stand) and -z is the back wall.

import * as THREE from "three";
import type { RoomId } from "@/lib/brain/stations";
import { makeWorkbench } from "./lab-workbenches";
import * as P from "./lab-props";

export type Kit = {
  anim: ((t: number, dt: number) => void)[];
  screens: Partial<Record<RoomId, InfoScreen>>;
};

const TAU = Math.PI * 2;
const metalDark = () => new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.85, roughness: 0.35 });
const metalMid = () => new THREE.MeshStandardMaterial({ color: 0x3a4258, metalness: 0.9, roughness: 0.28 });
const metalLight = () => new THREE.MeshStandardMaterial({ color: 0x9aa3b8, metalness: 1, roughness: 0.22 });
const glass = () => new THREE.MeshPhysicalMaterial({ color: 0xbfd7ff, metalness: 0, roughness: 0.05, transmission: 0.9, thickness: 0.2, transparent: true, opacity: 0.25 });
const glow = (hex: number | string, i = 2) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, toneMapped: false });
const std = (hex: number | string, rough = 0.5, metal = 0.2) => new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: metal });

function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
  return o;
}
function cyl(rt: number, rb: number, h: number, m: THREE.Material, seg = 24) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  o.castShadow = true; o.receiveShadow = true;
  return o;
}
function at<T extends THREE.Object3D>(o: T, x: number, y: number, z: number, ry = 0) {
  o.position.set(x, y, z); o.rotation.y = ry;
  return o;
}

// ---------- small live info screen (room status) ----------
export type InfoScreen = { mesh: THREE.Mesh; draw: (title: string, lines: string[], big?: string) => void };
export function makeInfoScreen(color: string, w = 2.4, h = 1.35): InfoScreen {
  const W = 512, H = Math.round((512 * h) / w);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  let last = "";
  return {
    mesh,
    draw(title, lines, big) {
      const key = title + lines.join("|") + big;
      if (key === last) return;
      last = key;
      g.fillStyle = "#070618"; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(255,255,255,0.03)";
      for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
      g.fillStyle = color; g.fillRect(0, 0, W, 6);
      g.fillStyle = color;
      g.font = "600 24px 'JetBrains Mono', ui-monospace, monospace";
      g.fillText(title.toUpperCase(), 20, 42);
      let y = 70;
      if (big) {
        g.fillStyle = "#fff";
        g.font = "700 64px 'Chakra Petch', 'Segoe UI', sans-serif";
        g.fillText(big, 20, y + 56);
        y += 84;
      }
      g.font = "22px 'IBM Plex Sans', 'Segoe UI', sans-serif";
      for (const line of lines) {
        if (y > H - 14) break;
        g.fillStyle = "#cfcaf5";
        let t = line;
        while (g.measureText(t).width > W - 40 && t.length > 4) t = t.slice(0, -2);
        g.fillText(t === line ? t : t + "…", 20, y + 22);
        y += 32;
      }
      tex.needsUpdate = true;
    },
  };
}

/** Screen on a post, facing the center. */
function screenStand(g: THREE.Group, s: InfoScreen, x: number, z: number, y = 2.3) {
  const post = cyl(0.05, 0.07, y - 0.6, metalMid(), 8);
  post.position.set(x, (y - 0.6) / 2, z - 0.08);
  g.add(post);
  const frame = box(2.55, 1.5, 0.08, metalDark(), x, y, z - 0.06);
  g.add(frame);
  s.mesh.position.set(x, y, z);
  g.add(s.mesh);
}

// ---------- room floor pad ----------
export function roomPad(g: THREE.Group, color: string) {
  const col = new THREE.Color(color);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.75, 3.75, 0.08, 6), new THREE.MeshStandardMaterial({ color: 0x12142a, metalness: 0.7, roughness: 0.4 }));
  pad.rotation.y = Math.PI / 6;
  pad.position.y = 0.04;
  pad.receiveShadow = true;
  g.add(pad);
  const edgePts = Array.from({ length: 7 }, (_, i) => {
    const a = (i / 6) * TAU + Math.PI / 6 + Math.PI / 2;
    return new THREE.Vector3(Math.cos(a) * 3.75, 0.09, Math.sin(a) * 3.75);
  });
  const edge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(1.6), toneMapped: false }));
  g.add(edge);
  const inner = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.16, 6), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.35, toneMapped: false }));
  inner.rotation.x = -Math.PI / 2;
  inner.rotation.z = Math.PI / 6;
  inner.position.set(0, 0.09, 1.8);
  g.add(inner);
}

function bench(kit: Kit, g: THREE.Group, kind: Parameters<typeof makeWorkbench>[0], accent: string, x: number, z: number, ry: number, y = 0) {
  const b = makeWorkbench(kind, accent);
  at(b.group, x, y, z, ry);
  g.add(b.group);
  kit.anim.push((t) => b.update(t));
}

// ---------- rooms ----------
const BUILD: Record<RoomId, (g: THREE.Group, kit: Kit, color: string) => void> = {
  // Server racks with blinking lights + a holo globe
  research(g, kit, color) {
    const leds = [glow(0x38bdf8, 3), glow(0x22c55e, 3), glow(0x38bdf8, 0.2)];
    for (let r = -1; r <= 0; r++) {
      const x = -1.9 + r * 1.3;
      g.add(box(1.2, 3, 1, metalDark(), x + 1.3, 1.5, -2.1));
      for (let i = 0; i < 8; i++) {
        g.add(box(1, 0.2, 0.05, metalMid(), x + 1.3, 0.35 + i * 0.33, -1.58));
        const led = box(0.07, 0.05, 0.03, leds[(i + r + 2) % 3], x + 1.65, 0.35 + i * 0.33, -1.55);
        led.castShadow = false;
        g.add(led);
      }
    }
    g.add(at(cyl(0.7, 0.85, 0.8, metalMid(), 32), 1.9, 0.4, -1.6));
    const globe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 2), new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.7, toneMapped: false }));
    globe.position.set(1.9, 1.9, -1.6);
    g.add(globe);
    kit.anim.push((t) => {
      globe.rotation.y = t * 0.5;
      leds[0].emissiveIntensity = Math.sin(t * 7) > 0 ? 3 : 0.3;
      leds[1].emissiveIntensity = Math.sin(t * 4.3 + 1) > 0.2 ? 3 : 0.3;
    });
    bench(kit, g, "research", color, 0.3, -0.2, 0);
  },

  // Round tactical table with a holo map
  war(g, kit, color) {
    g.add(at(cyl(1.5, 1.2, 0.95, metalDark(), 8), 0, 0.48, -1));
    g.add(at(cyl(1.6, 1.6, 0.08, metalLight(), 8), 0, 0.98, -1));
    const map = new THREE.Mesh(new THREE.CircleGeometry(1.45, 8), new THREE.MeshBasicMaterial({ color: 0x3b0b12, toneMapped: false }));
    map.rotation.x = -Math.PI / 2; map.position.set(0, 1.03, -1); g.add(map);
    const grid = new THREE.GridHelper(2.6, 10, color, color);
    (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.35;
    grid.position.set(0, 1.04, -1); g.add(grid);
    const holo = new THREE.Mesh(new THREE.TorusKnotGeometry(0.35, 0.06, 80, 8), new THREE.MeshBasicMaterial({ color, wireframe: true, toneMapped: false }));
    holo.position.set(0, 1.8, -1); g.add(holo);
    const blips = [0, 1, 2, 3].map((i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), glow(i % 2 ? 0x4ade80 : color, 3));
      g.add(b);
      return b;
    });
    kit.screens.war = makeInfoScreen(color);
    screenStand(g, kit.screens.war, 0, -2.9, 2.5);
    kit.anim.push((t) => {
      holo.rotation.y = t * 0.7; holo.rotation.x = Math.sin(t * 0.5) * 0.3;
      blips.forEach((b, i) => b.position.set(Math.cos(t * 0.4 + i * 1.6) * (0.5 + i * 0.2), 1.08, -1 + Math.sin(t * 0.4 + i * 1.6) * (0.5 + i * 0.2)));
    });
  },

  // Tall memory pillars with glowing cores
  archives(g, kit, color) {
    const cores: THREE.MeshStandardMaterial[] = [];
    for (let i = -1; i <= 1; i++) {
      const x = i * 1.5, z = -1.8 + Math.abs(i) * 0.5;
      g.add(at(cyl(0.55, 0.65, 0.3, metalMid(), 16), x, 0.15, z));
      const col = cyl(0.35, 0.35, 3, glass(), 16); col.position.set(x, 1.8, z); col.castShadow = false; g.add(col);
      const m = glow(color, 2.5); cores.push(m);
      const core = cyl(0.14, 0.14, 2.8, m, 8); core.position.set(x, 1.8, z); core.castShadow = false; g.add(core);
      g.add(at(cyl(0.45, 0.45, 0.2, metalLight(), 16), x, 3.4, z));
      for (let k = 0; k < 5; k++) {
        const disc = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.02, 6, 24), glow(color, 1.2));
        disc.rotation.x = Math.PI / 2; disc.position.set(x, 0.6 + k * 0.6, z); g.add(disc);
        kit.anim.push((t) => { disc.position.y = 0.4 + ((k * 0.6 + t * 0.5 + i) % 3); });
      }
    }
    kit.anim.push((t) => cores.forEach((m, i) => { m.emissiveIntensity = 2 + Math.sin(t * 2 + i) * 0.8; }));
  },

  // Content screens + a docked spaceship
  publishing(g, kit, color) {
    kit.screens.publishing = makeInfoScreen(color);
    screenStand(g, kit.screens.publishing, -1.6, -2.2, 2.3);
    // landing pad
    const pad = cyl(1.5, 1.6, 0.12, metalMid(), 32); pad.position.set(1.3, 0.06, -1.4); g.add(pad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.03, 6, 48), glow(color, 2)); ring.rotation.x = Math.PI / 2; ring.position.set(1.3, 0.14, -1.4); g.add(ring);
    // ship
    const ship = new THREE.Group();
    const hull = std(0xd9dce8, 0.3, 0.6);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.5, 6, 16), hull); body.rotation.x = Math.PI / 2; body.castShadow = true; ship.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.6, 16), hull); nose.rotation.x = Math.PI / 2; nose.position.z = 1.2; ship.add(nose);
    const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 10, 0, TAU, 0, Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x3ff0ff, roughness: 0.05, transmission: 0.5, transparent: true, opacity: 0.8 }));
    cockpit.position.set(0, 0.22, 0.5); ship.add(cockpit);
    for (const s of [-1, 1]) {
      const wing = box(1.1, 0.05, 0.6, hull, s * 0.7, 0, -0.2); wing.rotation.z = s * -0.12; ship.add(wing);
      const tip = box(0.06, 0.06, 0.5, glow(color, 3), s * 1.24, -0.06, -0.2); ship.add(tip);
      const eng = cyl(0.12, 0.15, 0.4, metalDark(), 12); eng.rotation.x = Math.PI / 2; eng.position.set(s * 0.32, -0.05, -0.95); ship.add(eng);
      const flame = new THREE.Mesh(new THREE.CircleGeometry(0.1, 12), glow(0x3ff0ff, 4)); flame.position.set(s * 0.32, -0.05, -1.16); flame.rotation.y = Math.PI; ship.add(flame);
    }
    ship.position.set(1.3, 0.75, -1.4);
    ship.rotation.y = -0.6;
    g.add(ship);
    kit.anim.push((t) => { ship.position.y = 0.75 + Math.sin(t * 1.2) * 0.06; ship.rotation.z = Math.sin(t * 0.8) * 0.04; });
  },

  // Code bench + test chamber
  workshop(g, kit, color) {
    bench(kit, g, "code", color, -1.4, -1.4, 0);
    g.add(at(cyl(0.9, 1, 0.18, metalMid(), 32), 1.8, 0.09, -1.5));
    const ch = cyl(0.75, 0.75, 2.2, glass(), 32); ch.position.set(1.8, 1.3, -1.5); ch.castShadow = false; g.add(ch);
    g.add(at(cyl(0.85, 0.85, 0.12, metalLight(), 32), 1.8, 2.45, -1.5));
    const scan = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.02, 6, 40), glow(0xf87171, 2)); scan.rotation.x = Math.PI / 2; g.add(scan);
    const cube = box(0.45, 0.45, 0.45, new THREE.MeshStandardMaterial({ color: 0xfca5a5, metalness: 0.4, roughness: 0.3, emissive: 0xdc2626, emissiveIntensity: 0.35 }), 1.8, 1.3, -1.5);
    g.add(cube);
    kit.anim.push((t) => { cube.rotation.set(t * 0.7, t, 0); scan.position.set(1.8, 0.3 + (Math.sin(t * 1.4) * 0.5 + 0.5) * 1.9, -1.5); });
  },

  // Off-duty: poker table, bar, stools
  quarters(g, kit) {
    const felt = new THREE.MeshStandardMaterial({ color: 0x0f5132, roughness: 0.9 });
    g.add(at(cyl(0.25, 0.35, 0.8, metalDark(), 12), -0.9, 0.4, -0.3));
    const top = cyl(1.15, 1.15, 0.1, std(0x5b3a1a, 0.5, 0.1), 8); top.position.set(-0.9, 0.82, -0.3); g.add(top);
    const cloth = cyl(1.0, 1.0, 0.02, felt, 8); cloth.position.set(-0.9, 0.88, -0.3); g.add(cloth);
    const chipCols = [0xef4444, 0x3b82f6, 0xfacc15, 0xffffff];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      for (let k = 0; k < 3 + (i % 3); k++) {
        const chip = cyl(0.07, 0.07, 0.025, std(chipCols[(i + k) % 4], 0.4), 12);
        chip.position.set(-0.9 + Math.cos(a) * 0.6, 0.9 + k * 0.027, -0.3 + Math.sin(a) * 0.6);
        g.add(chip);
      }
      const card = box(0.12, 0.005, 0.17, std(0xf8fafc, 0.6), -0.9 + Math.cos(a + 0.3) * 0.35, 0.895, -0.3 + Math.sin(a + 0.3) * 0.35);
      card.rotation.y = a; g.add(card);
    }
    // bar counter + bottles + neon
    g.add(box(2.6, 1.05, 0.6, std(0x23173a, 0.4, 0.4), 1.4, 0.53, -2.3));
    g.add(box(2.8, 0.07, 0.75, metalLight(), 1.4, 1.08, -2.3));
    const shelf = box(2.6, 0.05, 0.3, metalMid(), 1.4, 1.9, -2.95); g.add(shelf);
    const bottleCols = [0x22c55e, 0xf59e0b, 0x3b82f6, 0xef4444, 0xa855f7, 0x14b8a6];
    bottleCols.forEach((c, i) => {
      const b = cyl(0.06, 0.08, 0.36, new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.1, transmission: 0.4, transparent: true, opacity: 0.85 }), 10);
      b.position.set(0.4 + i * 0.4, 2.12, -2.95); g.add(b);
    });
    const neon = box(1.6, 0.08, 0.04, glow(0xff3fb4, 3), 1.4, 2.6, -3.05); g.add(neon);
    for (let i = 0; i < 3; i++) {
      g.add(at(cyl(0.04, 0.04, 0.75, metalLight(), 8), 0.6 + i * 0.8, 0.38, -1.6));
      g.add(at(cyl(0.22, 0.22, 0.08, std(0xff3fb4, 0.5), 16), 0.6 + i * 0.8, 0.78, -1.6));
    }
    kit.anim.push((t) => { (neon.material as THREE.MeshStandardMaterial).emissiveIntensity = Math.sin(t * 9) > -0.9 ? 3 : 0.4; });
  },

  // Fabricator + conveyor belt with products + business screen
  factory(g, kit, color) {
    g.add(box(1.8, 0.8, 1.6, metalDark(), -1.7, 0.4, -1.5));
    const plateMat = glow(color, 1.2);
    g.add(at(cyl(0.6, 0.6, 0.05, plateMat, 32), -1.7, 0.83, -1.5));
    const part = new THREE.Mesh(new THREE.TorusKnotGeometry(0.24, 0.08, 64, 8), new THREE.MeshStandardMaterial({ color: 0xf9a8d4, metalness: 0.6, roughness: 0.3, emissive: 0xdb2777, emissiveIntensity: 0.4 }));
    part.position.set(-1.7, 1.25, -1.5); g.add(part);
    const hood = box(1.7, 1.2, 1.5, glass(), -1.7, 1.45, -1.5); hood.castShadow = false; g.add(hood);
    // conveyor
    g.add(box(3.4, 0.5, 0.7, metalMid(), 0.9, 0.25, -0.4));
    const belt = box(3.4, 0.04, 0.6, std(0x111318, 0.9), 0.9, 0.52, -0.4); g.add(belt);
    const boxes = [0, 1, 2, 3].map((i) => {
      const b = box(0.32, 0.28, 0.32, std([0xc08457, 0xf472b6, 0xfacc15, 0x60a5fa][i], 0.7), 0, 0.68, -0.4);
      g.add(b);
      return b;
    });
    kit.screens.factory = makeInfoScreen(color);
    screenStand(g, kit.screens.factory, 1.1, -2.4, 2.4);
    kit.anim.push((t) => {
      part.rotation.y = t * 0.8; part.rotation.x = t * 0.3;
      plateMat.emissiveIntensity = 1 + Math.sin(t * 5) * 0.4;
      boxes.forEach((b, i) => { b.position.x = -0.7 + ((t * 0.45 + i * 0.8) % 3.2); });
    });
  },

  // Desk + satellite dish + inbox screen
  comms(g, kit, color) {
    bench(kit, g, "write", color, -0.9, -1.2, 0);
    const pole = cyl(0.06, 0.08, 2.4, metalLight()); pole.position.set(1.9, 1.2, -1.9); g.add(pole);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.75, 24, 12, 0, TAU, 0, Math.PI / 3.2), new THREE.MeshStandardMaterial({ color: 0xcfd6e6, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
    dish.position.set(1.9, 2.6, -1.9); dish.rotation.x = -Math.PI / 2 + 0.6; dish.castShadow = true; g.add(dish);
    kit.screens.comms = makeInfoScreen(color, 1.9, 1.1);
    kit.screens.comms.mesh.scale.setScalar(1);
    screenStand(g, kit.screens.comms, 1.6, -0.2, 1.9);
    kit.anim.push((t) => { dish.rotation.z = Math.sin(t * 0.4) * 0.6; });
  },

  // Counter, bell and sign
  review(g, kit, color) {
    g.add(box(3.6, 1.05, 0.9, metalMid(), 0, 0.53, -1.2));
    g.add(box(3.8, 0.08, 1.1, metalLight(), 0, 1.1, -1.2));
    const bell = new THREE.Group();
    bell.add(cyl(0.18, 0.2, 0.05, metalLight()));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, TAU, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 1, roughness: 0.15 }));
    dome.position.y = 0.03; bell.add(dome);
    bell.position.set(1.2, 1.17, -1.1); g.add(bell);
    const strip = box(3.6, 0.06, 0.04, glow(color, 3), 0, 0.9, -0.74); g.add(strip);
    bench(kit, g, "review", color, -0.3, -1.2, 0, 1.14);
  },

  // Vault door, gold stacks, money screen
  treasury(g, kit, color) {
    const vault = new THREE.Group();
    vault.add(at(cyl(1.15, 1.15, 0.3, metalDark(), 32), 0, 0, 0));
    (vault.children[0] as THREE.Mesh).rotation.x = Math.PI / 2;
    const door = cyl(0.95, 0.95, 0.12, std(0xb8a46a, 0.3, 0.9), 32); door.rotation.x = Math.PI / 2; door.position.z = 0.18; vault.add(door);
    const wheel = new THREE.Group();
    for (let i = 0; i < 3; i++) { const sp = box(1.1, 0.06, 0.06, metalLight()); sp.rotation.z = (i / 3) * Math.PI; wheel.add(sp); }
    wheel.position.z = 0.28; vault.add(wheel);
    vault.position.set(-1.6, 1.3, -2.6);
    g.add(vault);
    g.add(box(2.4, 2.6, 0.2, metalMid(), -1.6, 1.3, -2.85));
    const gold = std(0xfacc15, 0.25, 1);
    for (let i = 0; i < 5; i++) {
      for (let k = 0; k < 2 + ((i * 7) % 4); k++) {
        const coin = cyl(0.16, 0.16, 0.06, gold, 16);
        coin.position.set(0.4 + (i % 3) * 0.45, 0.03 + k * 0.065, -1.2 + Math.floor(i / 3) * 0.45);
        g.add(coin);
      }
    }
    const bar = box(0.5, 0.18, 0.24, gold, 1.5, 0.09, -0.9); g.add(bar);
    g.add(box(0.5, 0.18, 0.24, gold, 1.5, 0.27, -0.9));
    kit.screens.treasury = makeInfoScreen(color);
    screenStand(g, kit.screens.treasury, 1.3, -2.4, 2.4);
    kit.anim.push((t) => { wheel.rotation.z = Math.sin(t * 0.3) * 0.5; });
  },
};

/** Build one room group at its spot on the ring, facing the center. */
// Extra props from the lab kit (concept-art style), placed at the sides of each pad so robots keep the middle.
const DRESS: Record<RoomId, (g: THREE.Group, a: Kit["anim"]) => void> = {
  research(g, a) { P.place(g, a, P.stasisTube("cyan"), -2.6, 0.5, 0.4); P.place(g, a, P.holoGlobe(), 2.6, 0.7); P.place(g, a, P.lightPillar("cyan"), -2.9, -1.5); },
  war(g, a) { P.place(g, a, P.securityCam(), -2.6, -1.8, 0.6); P.place(g, a, P.crate("violet"), 2.5, -1.7, -0.3); P.place(g, a, P.kiosk(), 2.7, 0.7, -0.6); },
  archives(g, a) { P.place(g, a, P.shelf(), -2.5, 0.9, 1.0); P.place(g, a, P.plant(), 2.8, 0.9); },
  publishing(g, a) { P.place(g, a, P.plant(), -2.8, 0.9); P.place(g, a, P.kiosk(), 2.6, 0.7, -0.6); },
  workshop(g, a) { P.place(g, a, P.robotArm(), -2.4, 0.7, 0.6); P.place(g, a, P.crate("cyan"), 2.6, 0.9, -0.4); P.place(g, a, P.hazardBarrel(), 2.9, 0.1); },
  quarters(g, a) { P.place(g, a, P.plant(), -2.8, 0.9); P.place(g, a, P.lightPillar("violet"), 2.9, 0.8); },
  factory(g, a) { P.place(g, a, P.robotArm(), 2.6, 0.8, -0.8); P.place(g, a, P.hazardBarrel(), -2.8, 0.6); P.place(g, a, P.hazardBarrel(), -2.4, 1.15); },
  comms(g, a) { P.place(g, a, P.securityCam(), 2.7, 0.6, -0.6); P.place(g, a, P.lightPillar("cyan"), -2.8, 0.7); },
  review(g, a) { P.place(g, a, P.kiosk(), -2.6, 0.7, 0.5); P.place(g, a, P.plant(), 2.8, 0.8); },
  treasury(g, a) { P.place(g, a, P.crate("violet"), 2.6, 0.8, -0.3); P.place(g, a, P.crate("violet", 0.75), 2.6, 0.8, 0.2).position.y = 0.62; P.place(g, a, P.securityCam(), -2.8, 0.4, 0.7); },
};

/** Build one room group at its spot on the ring, facing the center. */
export function buildRoom(id: RoomId, color: string, kit: Kit) {
  const g = new THREE.Group();
  roomPad(g, color);
  BUILD[id](g, kit, color);
  DRESS[id]?.(g, kit.anim);
  return g;
}

// ---------- the Station Chief's platform in the middle ----------
export function chiefPlatform(scene: THREE.Scene, accent: number, kit: Kit) {
  const g = new THREE.Group();
  const base = cyl(2.2, 2.5, 0.35, metalMid(), 48); base.position.y = 0.17; g.add(base);
  const top = cyl(2.05, 2.05, 0.04, new THREE.MeshStandardMaterial({ color: 0x1a1640, metalness: 0.6, roughness: 0.3 }), 48); top.position.y = 0.37; g.add(top);
  const ringMat = glow(accent, 3);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.04, 8, 96), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.38; g.add(ring);
  const inner = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.95, 48), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.6, toneMapped: false }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.4; g.add(inner);
  // orbiting mini screens around the chief
  const minis: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.32), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x3ff0ff : 0x8b5cf6, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false }));
    g.add(m);
    minis.push(m);
  }
  scene.add(g);
  kit.anim.push((t) => {
    ringMat.emissiveIntensity = 2.5 + Math.sin(t * 2) * 0.7;
    minis.forEach((m, i) => {
      const a = t * 0.4 + (i / 4) * TAU;
      m.position.set(Math.cos(a) * 1.5, 2.9 + Math.sin(t + i) * 0.1, Math.sin(a) * 1.5);
      m.lookAt(0, 2.9, 0);
    });
  });
  return { height: 0.4 };
}
