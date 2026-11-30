"use client";

// The Command Base as a small 3D space station. Agents are robots that walk
// to the station that matches what they're doing. A wall of live screens shows
// what each one is up to, and a holo display shows the station's status.

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { STATIONS, station, type Status } from "@/lib/brain/stations";
import type { WorldAgent } from "@/lib/brain/world";
import { makeWorkbench, type BenchKind } from "./lab-workbenches";
import { buildSpace, buildShell, lobbyBeams, makeAgentScreen, makeHoloStatus, type ScreenAgent } from "./station-parts";

type Props = {
  agents: WorldAgent[];
  reviews?: number;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onFail: () => void;
};

// Where each station sits in the room (x, z) and which way a worker faces.
const LAB: Record<Status, { x: number; z: number; face: number }> = {
  researching: { x: -10, z: -6, face: Math.PI },
  thinking: { x: 0, z: -6.5, face: Math.PI },
  browsing: { x: 10, z: -6, face: Math.PI },
  coding: { x: -11, z: 1, face: -Math.PI / 2 },
  idle: { x: 0, z: 1, face: 0 },
  designing: { x: 11, z: 1, face: Math.PI / 2 },
  writing: { x: -10, z: 7.5, face: 0 },
  waiting: { x: 0, z: 8, face: 0 },
  testing: { x: 10, z: 7.5, face: 0 },
};
// Where the robot stands, relative to the station (in front of the machine).
const STAND: Record<Status, [number, number]> = {
  researching: [0, 2.2], thinking: [0, 2.6], browsing: [0, 2.4],
  coding: [2.2, 0], idle: [0, 0], designing: [-2.4, 0],
  writing: [0, -2.2], waiting: [0, -2.2], testing: [0, -2.4],
};

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function hueFor(name: string) {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h / 360;
}

// ---------- textures drawn in code ----------
function panelTexture(size = 512, base = "#1a1f33", line = "#262c48", tiles = 4) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  // fine brushed noise
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`;
    g.fillRect(Math.random() * size, Math.random() * size, Math.random() * 18, 1);
  }
  const step = size / tiles;
  g.strokeStyle = line;
  g.lineWidth = 3;
  for (let i = 0; i <= tiles; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, size); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(size, i * step); g.stroke();
  }
  // rivets
  g.fillStyle = "rgba(255,255,255,0.12)";
  for (let x = 0; x < tiles; x++) for (let y = 0; y < tiles; y++) {
    for (const [dx, dy] of [[10, 10], [step - 10, 10], [10, step - 10], [step - 10, step - 10]]) {
      g.beginPath(); g.arc(x * step + dx, y * step + dy, 2.2, 0, Math.PI * 2); g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

type Screen = { tex: THREE.CanvasTexture; draw: (t: number) => void };

function textScreen(title: string, sub: string, color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#07060f"; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(12, 12, 488, 232);
  g.fillStyle = color; g.font = "bold 54px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText(title, 256, 120);
  g.font = "28px system-ui, sans-serif"; g.globalAlpha = 0.8;
  g.fillText(sub, 256, 175);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- the component ----------
export default function Lab3D({ agents, reviews = 0, selected, onSelect, onFail }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ update: (a: WorldAgent[], sel: string | null, reviews: number) => void } | null>(null);
  const propsRef = useRef({ onSelect, onFail });
  propsRef.current = { onSelect, onFail };

  useEffect(() => {
    const host = hostRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      propsRef.current.onFail();
      return;
    }
    const small = host.clientWidth < 700;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);

    const labels = new CSS2DRenderer();
    labels.setSize(host.clientWidth, host.clientHeight);
    Object.assign(labels.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    const space = buildSpace(scene);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;

    const camera = new THREE.PerspectiveCamera(small ? 50 : 40, host.clientWidth / host.clientHeight, 0.1, 400);
    // phones: higher and more top-down so the whole station fits a tall screen
    if (small) camera.position.set(0, 41, 21); else camera.position.set(0, 17, 23);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 2, -1);
    controls.enableDamping = true;
    controls.autoRotate = false;
    controls.minDistance = 8;
    controls.maxDistance = 52;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = 1.25;
    controls.enablePan = false;

    // post effects: soft glow on screens and lights (desktop only, for speed)
    const composer = small ? null : new EffectComposer(renderer);
    if (composer) {
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(host.clientWidth, host.clientHeight), 0.45, 0.4, 0.82));
      composer.addPass(new OutputPass());
    }

    // ---------- lights ----------
    scene.add(new THREE.HemisphereLight(0x8fa0ff, 0x0a0a14, 0.35));
    const key = new THREE.DirectionalLight(0xdfe6ff, 1.6);
    key.position.set(-8, 22, 12);
    key.castShadow = true;
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -20, right: 20, top: 16, bottom: -16, near: 1, far: 60 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.02;
    scene.add(key);

    // ---------- materials ----------
    const metalDark = new THREE.MeshStandardMaterial({ color: 0x1b2030, metalness: 0.85, roughness: 0.35 });
    const metalMid = new THREE.MeshStandardMaterial({ color: 0x3a4258, metalness: 0.9, roughness: 0.28 });
    const metalLight = new THREE.MeshStandardMaterial({ color: 0x9aa3b8, metalness: 1, roughness: 0.22 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x0c0d12, metalness: 0, roughness: 0.9 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfd7ff, metalness: 0, roughness: 0.05, transmission: 0.9, thickness: 0.2, transparent: true, opacity: 0.25 });
    const glow = (hex: number, i = 2) => new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: i, toneMapped: false });

    const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
      return o;
    };
    const cyl = (rt: number, rb: number, h: number, m: THREE.Material, seg = 24) => {
      const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
      o.castShadow = true; o.receiveShadow = true;
      return o;
    };

    // ---------- station shell: round deck, curved windows, space outside ----------
    const floorTex = panelTexture(512, "#151829", "#262b4a", 4);
    const accent = new THREE.Color().setHSL(0.73, 0.9, 0.62).getHex();
    buildShell(scene, floorTex, accent);
    // rim lights so the deck edge glows
    for (const [x, z, c] of [[-14, -10, 0x8b5cf6], [14, -10, 0x3ff0ff], [0, 14, 0xff3fb4]] as const) {
      const l = new THREE.PointLight(c, 18, 22, 1.6);
      l.position.set(x, 5, z);
      scene.add(l);
    }
    const beams = lobbyBeams(scene, LAB.idle.x, LAB.idle.z, 0x8b5cf6);

    // ---------- stations ----------
    const anim: ((t: number, dt: number) => void)[] = [];
    const screens: Screen[] = [];
    const stationLights: Record<string, THREE.PointLight> = {};

    function addLabel(text: string, color: string, parent: THREE.Object3D, y: number) {
      const el = document.createElement("div");
      el.textContent = text;
      Object.assign(el.style, {
        font: "600 10px/1 ui-monospace, monospace", letterSpacing: "0.14em", textTransform: "uppercase",
        color, padding: "3px 6px", borderRadius: "4px", background: "rgba(5,6,12,0.65)", border: `1px solid ${color}55`,
        whiteSpace: "nowrap",
      });
      const o = new CSS2DObject(el);
      o.position.set(0, y, 0);
      parent.add(o);
      return el;
    }

    const stationLabelEls: Partial<Record<Status, HTMLDivElement>> = {};
    function station3d(key: Status, build: (g: THREE.Group) => void, labelY = 3.4) {
      const s = LAB[key];
      const g = new THREE.Group();
      g.position.set(s.x, 0, s.z);
      build(g);
      const col = new THREE.Color(STATIONS[key].color);
      const light = new THREE.PointLight(col, 0, 9, 1.8);
      light.position.set(0, 2.6, 0);
      g.add(light);
      stationLights[key] = light;
      stationLabelEls[key] = addLabel(`${STATIONS[key].icon} ${STATIONS[key].name}`, STATIONS[key].color, g, labelY);
      scene.add(g);
    }

    // Data Archive: server racks with blinking lights
    station3d("researching", (g) => {
      const ledMats = [glow(0x38bdf8, 3), glow(0x22c55e, 3), glow(0x38bdf8, 0.2)];
      for (let r = -1; r <= 1; r++) {
        const rack = box(1.5, 3.4, 1.2, metalDark, r * 1.7, 1.7, -0.4);
        g.add(rack);
        g.add(box(1.36, 3.2, 0.04, glass, r * 1.7, 1.7, 0.22));
        for (let i = 0; i < 9; i++) {
          g.add(box(1.2, 0.22, 0.05, metalMid, r * 1.7, 0.4 + i * 0.34, 0.18));
          const led = box(0.07, 0.05, 0.03, ledMats[(i + r) % 3], r * 1.7 + 0.45, 0.4 + i * 0.34, 0.22);
          led.castShadow = false;
          g.add(led);
        }
      }
      bench(g, "research", "#38bdf8", -3.8, 1, Math.PI / 2);
      anim.push((t) => {
        ledMats[0].emissiveIntensity = Math.sin(t * 7) > 0 ? 3 : 0.3;
        ledMats[1].emissiveIntensity = Math.sin(t * 4.3 + 1) > 0.2 ? 3 : 0.3;
      });
    });

    // Neural Core: a reactor with spinning rings
    station3d("thinking", (g) => {
      g.add(cyl(1.4, 1.6, 0.4, metalMid, 32)).position.y = 0.2;
      const column = cyl(0.55, 0.55, 3, glass, 32); column.position.y = 1.9; column.castShadow = false; g.add(column);
      const coreMat = glow(0xa78bfa, 3);
      const core = cyl(0.28, 0.28, 2.8, coreMat, 16); core.position.y = 1.9; core.castShadow = false; g.add(core);
      g.add(cyl(0.75, 0.75, 0.25, metalLight, 32)).position.y = 3.5;
      const rings = [0, 1, 2].map((i) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1 + i * 0.25, 0.04, 8, 64), i === 1 ? glow(0xc4b5fd, 2) : metalLight);
        ring.position.y = 1.2 + i * 0.7; g.add(ring);
        return ring;
      });
      anim.push((t) => {
        rings.forEach((r, i) => { r.rotation.x = Math.sin(t * 0.6 + i) * 0.6; r.rotation.y = t * (0.6 + i * 0.3); });
        coreMat.emissiveIntensity = 2.4 + Math.sin(t * 3) * 0.8;
      });
    }, 4.2);

    // Holo Net: a hologram globe
    station3d("browsing", (g) => {
      g.add(cyl(0.9, 1.1, 1, metalMid, 32)).position.y = 0.5;
      g.add(cyl(0.95, 0.95, 0.06, glow(0x22d3ee, 2), 32)).position.y = 1.03;
      const globe = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.1, 2),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.7, toneMapped: false }),
      );
      globe.position.y = 2.4; g.add(globe);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.85, 24, 16), new THREE.MeshBasicMaterial({ color: 0x0e7490, transparent: true, opacity: 0.25 }));
      inner.position.y = 2.4; g.add(inner);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 1.4, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.08, side: THREE.DoubleSide }));
      beam.position.y = 1.7; g.add(beam);
      anim.push((t) => { globe.rotation.y = t * 0.5; globe.position.y = 2.4 + Math.sin(t * 1.5) * 0.08; });
    }, 4);

    // Workbenches (Prism's kit): motion every frame, screens ~4x a second
    function bench(g: THREE.Group, kind: BenchKind, accent: string, x: number, z: number, rotY: number, y = 0) {
      const b = makeWorkbench(kind, accent);
      b.group.position.set(x, y, z);
      b.group.rotation.y = rotY;
      g.add(b.group);
      anim.push((t) => b.update(t));
    }

    station3d("coding", (g) => bench(g, "code", "#4ade80", 0, 0, Math.PI / 2));

    // Docking Bay: charging pads
    station3d("idle", (g) => {
      for (let i = -1; i <= 1; i++) {
        const pad = cyl(0.75, 0.85, 0.1, metalMid, 32); pad.position.set(i * 1.5, 0.05, 0); g.add(pad);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.03, 8, 48), glow(0x94a3b8, 1.5));
        ring.rotation.x = Math.PI / 2; ring.position.set(i * 1.5, 0.11, 0); g.add(ring);
      }
    }, 0.15);

    // Fabricator: machine with a robot arm building something
    station3d("designing", (g) => {
      g.add(box(2.6, 0.9, 2.2, metalDark, 0, 0.45, 0));
      const plateMat = glow(0xf472b6, 1.2);
      const plate = cyl(0.8, 0.8, 0.05, plateMat, 32); plate.position.y = 0.93; g.add(plate);
      const part = new THREE.Mesh(new THREE.TorusKnotGeometry(0.32, 0.1, 64, 8), new THREE.MeshStandardMaterial({ color: 0xf9a8d4, metalness: 0.6, roughness: 0.3, emissive: 0xdb2777, emissiveIntensity: 0.4 }));
      part.position.y = 1.4; part.castShadow = true; g.add(part);
      // arm
      const arm = new THREE.Group(); arm.position.set(0.9, 0.9, -0.7); g.add(arm);
      const base = cyl(0.25, 0.3, 0.3, metalLight); base.position.y = 0.15; arm.add(base);
      const upper = new THREE.Group(); upper.position.y = 0.3; arm.add(upper);
      const seg1 = cyl(0.08, 0.1, 1.2, metalLight); seg1.position.y = 0.6; upper.add(seg1);
      const elbow = new THREE.Group(); elbow.position.y = 1.2; upper.add(elbow);
      const seg2 = cyl(0.06, 0.08, 0.9, metalLight); seg2.position.y = 0.45; elbow.add(seg2);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 8), glow(0xf472b6, 4)); tip.position.y = 0.9; elbow.add(tip);
      // glass hood
      const hood = box(2.4, 1.6, 2, glass, 0, 1.75, 0); hood.castShadow = false; g.add(hood);
      bench(g, "fabricate", "#f472b6", 3.6, 0, -Math.PI / 2);
      anim.push((t) => {
        part.rotation.y = t * 0.8; part.rotation.x = t * 0.3;
        arm.rotation.y = -0.9 + Math.sin(t * 0.9) * 0.5;
        upper.rotation.z = 0.5 + Math.sin(t * 1.3) * 0.2;
        elbow.rotation.z = 1.4 + Math.sin(t * 1.7) * 0.25;
        plateMat.emissiveIntensity = 1 + Math.sin(t * 5) * 0.4;
      });
    }, 3.6);

    // Comms Deck: desk + satellite dish
    station3d("writing", (g) => {
      bench(g, "write", "#fbbf24", 0, 0, Math.PI);
      const pole = cyl(0.06, 0.08, 2.6, metalLight); pole.position.set(-2.2, 1.3, 0.4); g.add(pole);
      const dish = new THREE.Mesh(new THREE.SphereGeometry(0.8, 24, 12, 0, Math.PI * 2, 0, Math.PI / 3.2), new THREE.MeshStandardMaterial({ color: 0xcfd6e6, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
      dish.position.set(-2.2, 2.8, 0.4); dish.rotation.x = -Math.PI / 2 + 0.6; dish.castShadow = true; g.add(dish);
      const feed = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glow(0xfbbf24, 4)); feed.position.set(-2.2, 3.1, 0.9); g.add(feed);
      anim.push((t) => { dish.rotation.z = Math.sin(t * 0.4) * 0.6; });
    }, 3.8);

    // Review Bay: counter, big screen, bell
    station3d("waiting", (g) => {
      g.add(box(4.2, 1.1, 1, metalMid, 0, 0.55, 0));
      g.add(box(4.4, 0.08, 1.2, metalLight, 0, 1.14, 0));
      const bell = new THREE.Group();
      bell.add(cyl(0.18, 0.2, 0.05, metalLight)).position.y = 0.03;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 1, roughness: 0.15 }));
      dome.position.y = 0.05; dome.castShadow = true; bell.add(dome);
      bell.position.set(1.4, 1.18, 0.1); g.add(bell);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), new THREE.MeshBasicMaterial({ map: textScreen("REVIEW BAY", "Waiting for your OK", "#fb923c"), toneMapped: false }));
      sign.position.set(0, 0.6, 0.51); g.add(sign);
      bench(g, "review", "#fb923c", 0, 0, 0, 1.18);
    }, 4.2);

    // Sim Lab: glass test chamber with a spinning test object
    station3d("testing", (g) => {
      g.add(cyl(1.3, 1.4, 0.2, metalMid, 32)).position.y = 0.1;
      const chamber = cyl(1.1, 1.1, 2.6, glass, 32); chamber.position.y = 1.5; chamber.castShadow = false; g.add(chamber);
      g.add(cyl(1.2, 1.2, 0.15, metalLight, 32)).position.y = 2.85;
      const ringMat = glow(0xf87171, 2);
      const scan = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.025, 8, 48), ringMat); scan.rotation.x = Math.PI / 2; g.add(scan);
      const cube = box(0.6, 0.6, 0.6, new THREE.MeshStandardMaterial({ color: 0xfca5a5, metalness: 0.4, roughness: 0.3, emissive: 0xdc2626, emissiveIntensity: 0.35 }), 0, 1.5, 0);
      g.add(cube);
      bench(g, "test", "#f87171", 3.6, 0, -Math.PI / 2);
      anim.push((t) => {
        cube.rotation.set(t * 0.7, t, 0);
        scan.position.y = 0.4 + (Math.sin(t * 1.4) * 0.5 + 0.5) * 2.2;
      });
    });

    // ---------- wall of live agent screens + station status ----------
    const WALL_R = 16.2, WALL_Y = 5.8;
    const holo = makeHoloStatus();
    scene.add(holo.group);
    const agentScreens = new Map<string, ReturnType<typeof makeAgentScreen>>();
    function placeWall(ids: string[]) {
      // center slot is the status display; agent screens fan out left and right
      const n = ids.length + 1;
      const w = Math.min(4.8, (2.55 * WALL_R) / n - 0.35);
      const step = (w + 0.35) / WALL_R;
      const slots = ids.map((_, i) => (i % 2 ? 1 : -1) * Math.ceil((i + 1) / 2));
      const angle = (k: number) => -Math.PI / 2 + k * step;
      holo.group.position.set(0, WALL_Y + 0.2, -WALL_R + 0.6);
      ids.forEach((id, i) => {
        const sc = agentScreens.get(id)!;
        const a = angle(slots[i]);
        sc.group.position.set(Math.cos(a) * WALL_R, WALL_Y, Math.sin(a) * WALL_R);
        sc.group.lookAt(0, WALL_Y - 2.2, 0);
        sc.group.scale.setScalar(w / 3.6);
      });
    }

    // ---------- robots ----------
    type Bot = {
      id: string; group: THREE.Group; visorMat: THREE.MeshStandardMaterial;
      legs: THREE.Object3D[]; arms: THREE.Object3D[]; head: THREE.Object3D;
      target: THREE.Vector3; face: number; status: Status; phase: number;
      labelEl: HTMLDivElement; bubbleEl: HTMLDivElement; ring: THREE.Mesh; tagObj: CSS2DObject;
    };
    const bots = new Map<string, Bot>();

    function makeBot(a: WorldAgent): Bot {
      const hue = hueFor(a.name);
      const shell = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.18, 0.82), metalness: 0.55, roughness: 0.3 });
      const trim = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(hue, 0.6, 0.45), metalness: 0.7, roughness: 0.35 });
      const visorMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: new THREE.Color().setHSL(hue, 0.9, 0.6), emissiveIntensity: 2.2, toneMapped: false });
      const group = new THREE.Group();
      const body = new THREE.Group(); group.add(body);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.45, 6, 16), shell);
      torso.position.y = 1.05; torso.castShadow = true; body.add(torso);
      const chest = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.05), visorMat); chest.position.set(0, 1.12, 0.31); body.add(chest);
      const head = new THREE.Group(); head.position.y = 1.72; body.add(head);
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 14), shell); skull.castShadow = true; head.add(skull);
      const visor = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 4, 12), visorMat); visor.rotation.z = Math.PI / 2; visor.position.set(0, 0.02, 0.25); head.add(visor);
      const antenna = cyl(0.015, 0.015, 0.25, trim, 6); antenna.position.y = 0.38; head.add(antenna);
      const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), visorMat); tipBall.position.y = 0.52; head.add(tipBall);
      const limb = (r: number, h: number, x: number, y: number) => {
        const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, h, 4, 10), trim);
        m.position.y = -h / 2 - r; m.castShadow = true; pivot.add(m);
        body.add(pivot);
        return pivot;
      };
      const legs = [limb(0.09, 0.32, -0.14, 0.58), limb(0.09, 0.32, 0.14, 0.58)];
      const arms = [limb(0.07, 0.38, -0.42, 1.35), limb(0.07, 0.38, 0.42, 1.35)];
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; group.add(ring);
      group.traverse((o) => { o.userData.agentId = a.id; });

      // name tag + "what I'm doing" bubble
      const tag = document.createElement("div");
      Object.assign(tag.style, { display: "flex", flexDirection: "column", alignItems: "center", gap: "3px", transform: "translateY(-6px)" });
      const bubbleEl = document.createElement("div");
      // a little holo screen over the robot's head
      Object.assign(bubbleEl.style, {
        maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        font: "500 10px/1.3 var(--font-mono, ui-monospace), monospace", color: "#e7e5fb", padding: "4px 8px",
        background: "linear-gradient(180deg, rgba(20,16,52,0.9), rgba(8,8,24,0.9))", borderLeft: "2px solid #3f3f46",
        clipPath: "polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%)",
        boxShadow: "0 0 12px rgba(139,92,246,0.25)",
      });
      const labelEl = document.createElement("div");
      Object.assign(labelEl.style, {
        font: "600 11px/1 var(--font-display, system-ui), sans-serif", letterSpacing: "0.08em", textTransform: "uppercase",
        color: "#fff", padding: "3px 8px", background: "rgba(8,8,24,0.82)", border: "1px solid rgba(139,92,246,0.45)",
        whiteSpace: "nowrap",
      });
      labelEl.textContent = `${a.emoji} ${a.name}`;
      tag.append(bubbleEl, labelEl);
      const tagObj = new CSS2DObject(tag); tagObj.position.y = 2.45; group.add(tagObj);

      group.scale.setScalar(1.35);
      const spot = LAB.idle;
      group.position.set(spot.x + rand(-1.5, 1.5), 0, spot.z + rand(-0.5, 0.5));
      scene.add(group);
      return {
        id: a.id, group, visorMat, legs, arms, head, target: group.position.clone(), face: 0,
        status: "idle", phase: rand(0, 6), labelEl, bubbleEl, ring, tagObj,
      };
    }

    function update(list: WorldAgent[], sel: string | null, reviewCount: number) {
      const seen = new Set<string>();
      const groups: Partial<Record<Status, WorldAgent[]>> = {};
      for (const a of list) (groups[(a.status in LAB ? a.status : "idle") as Status] ??= []).push(a);
      for (const a of list) {
        seen.add(a.id);
        const b = bots.get(a.id) ?? makeBot(a);
        bots.set(a.id, b);
        const st = (a.status in LAB ? a.status : "idle") as Status;
        const g = groups[st]!;
        const i = g.findIndex((x) => x.id === a.id);
        const s = LAB[st];
        const [sx, sz] = STAND[st];
        // spread side by side along the station's front; crowds stagger into two rows
        const spread = (i - (g.length - 1) / 2) * 1.6;
        const back = g.length > 3 && i % 2 ? 1.3 : 0;
        const away = Math.sign(sx || sz) * back; // step back from the machine
        const sideways = Math.abs(sx) > 0 ? [away, spread] : [spread, away];
        b.target.set(s.x + sx + sideways[0], 0, s.z + sz + sideways[1]);
        b.face = s.face;
        b.status = st;
        b.labelEl.textContent = `${a.emoji} ${a.name} · LV${a.level ?? 1}`;
        b.bubbleEl.textContent = a.detail || station(st).verb;
        b.bubbleEl.style.borderLeftColor = station(st).color;
        // bubbles only when there's room (or for the robot you tapped)
        const roomy = g.length <= 2 || sel === a.id;
        b.bubbleEl.style.display = st !== "idle" && roomy ? "block" : "none";
        b.ring.visible = sel === a.id;
        // crowded spots: smaller tags on two heights so names don't pile up
        const crowded = g.length > 2;
        b.labelEl.style.fontSize = crowded ? "9px" : "11px";
        b.tagObj.position.y = crowded && i % 2 ? 2.95 : 2.45;
      }
      for (const [id, b] of bots) if (!seen.has(id)) { scene.remove(b.group); bots.delete(id); }

      // live screens: one per agent
      let wallChanged = false;
      for (const a of list) {
        let sc = agentScreens.get(a.id);
        if (!sc) {
          sc = makeAgentScreen();
          sc.group.traverse((o) => { o.userData.screenAgent = a.id; });
          scene.add(sc.group);
          agentScreens.set(a.id, sc);
          wallChanged = true;
        }
        const st = (a.status in LAB ? a.status : "idle") as Status;
        const info = station(st);
        const data: ScreenAgent = {
          name: a.name, emoji: a.emoji, role: a.role, verb: info.verb, station: STATIONS[st].name, color: info.color,
          detail: a.detail, log: a.log ?? [], memories: a.memories ?? 0, busy: st !== "idle", ago: ago(a.at), level: a.level ?? 1,
        };
        sc.draw(data);
      }
      for (const [id, sc] of agentScreens) if (!seen.has(id)) { scene.remove(sc.group); agentScreens.delete(id); wallChanged = true; }
      if (wallChanged) placeWall(list.map((a) => a.id));
      for (const [id, sc] of agentScreens) sc.group.position.y = WALL_Y + (sel === id ? 0.3 : 0);
      const crew = list.filter((a) => !a.isBuilder);
      holo.draw({ working: crew.filter((a) => a.status !== "idle" && a.status in LAB).length, total: crew.length, reviews: reviewCount });
      const busy = new Set(list.map((a) => a.status));
      for (const k of Object.keys(LAB) as Status[]) {
        stationLights[k].intensity = busy.has(k) && k !== "idle" ? 14 : 0;
        const el = stationLabelEls[k];
        if (el) el.style.opacity = busy.has(k) ? "1" : "0.55";
      }
    }
    apiRef.current = { update };

    // ---------- click a robot to select it ----------
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    let downAt: [number, number] | null = null;
    const el = renderer.domElement;
    const onDown = (e: PointerEvent) => { downAt = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
      const r = el.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hits = ray.intersectObjects([...bots.values()].map((b) => b.group).concat([...agentScreens.values()].map((s) => s.group)), true);
      const u = hits[0]?.object.userData;
      propsRef.current.onSelect(u ? u.agentId ?? u.screenAgent ?? null : null);
    };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);

    // ---------- resize ----------
    const ro = new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h); labels.setSize(w, h); composer?.setSize(w, h);
    });
    ro.observe(host);

    // ---------- loop ----------
    const clock = new THREE.Clock();
    let raf = 0;
    let screenTick = 0;
    const tmp = new THREE.Vector3();
    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      for (const f of anim) f(t, dt);
      space.update(t);
      beams.update(t);
      holo.update(t, camera);
      screenTick += dt;
      if (screenTick > 0.25) { screenTick = 0; for (const s of screens) s.draw(t); }

      for (const b of bots.values()) {
        const p = b.group.position;
        tmp.subVectors(b.target, p); tmp.y = 0;
        const d = tmp.length();
        const walking = d > 0.06;
        if (walking) {
          tmp.normalize();
          const step = Math.min(d, 2.6 * dt);
          p.addScaledVector(tmp, step);
          const want = Math.atan2(tmp.x, tmp.z);
          b.group.rotation.y += Math.atan2(Math.sin(want - b.group.rotation.y), Math.cos(want - b.group.rotation.y)) * Math.min(1, dt * 10);
          const s = Math.sin(t * 10 + b.phase);
          b.legs[0].rotation.x = s * 0.6; b.legs[1].rotation.x = -s * 0.6;
          b.arms[0].rotation.x = -s * 0.5; b.arms[1].rotation.x = s * 0.5;
          b.group.children[0].position.y = Math.abs(Math.cos(t * 10 + b.phase)) * 0.05;
        } else {
          b.group.rotation.y += Math.atan2(Math.sin(b.face - b.group.rotation.y), Math.cos(b.face - b.group.rotation.y)) * Math.min(1, dt * 6);
          b.legs[0].rotation.x *= 0.85; b.legs[1].rotation.x *= 0.85;
          const working = b.status !== "idle" && b.status !== "waiting";
          if (working) {
            // busy hands (typing, building, testing)
            b.arms[0].rotation.x = -0.9 + Math.sin(t * 14 + b.phase) * 0.12;
            b.arms[1].rotation.x = -0.9 + Math.sin(t * 14 + b.phase + 1.5) * 0.12;
            b.head.rotation.x = 0.15 + Math.sin(t * 1.3 + b.phase) * 0.05;
          } else if (b.status === "waiting") {
            // one hand up: "ready for review"
            b.arms[1].rotation.x = -2.6 + Math.sin(t * 4 + b.phase) * 0.15;
            b.arms[0].rotation.x *= 0.85;
            b.head.rotation.x = -0.1;
          } else {
            b.arms[0].rotation.x *= 0.85; b.arms[1].rotation.x *= 0.85;
            b.head.rotation.y = Math.sin(t * 0.5 + b.phase) * 0.4;
          }
          b.group.children[0].position.y = Math.sin(t * 2 + b.phase) * 0.02;
        }
        b.visorMat.emissiveIntensity = b.status === "idle" ? 1.2 : 2.2 + Math.sin(t * 6 + b.phase) * 0.6;
        b.ring.rotation.z = t;
      }

      controls.update();
      if (composer) composer.render(); else renderer.render(scene, camera);
      labels.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      controls.dispose();
      pmrem.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((x) => x.dispose());
      });
      renderer.dispose();
      host.innerHTML = "";
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    apiRef.current?.update(agents, selected, reviews);
  }, [agents, selected, reviews]);

  return <div ref={hostRef} className="absolute inset-0 touch-none" />;
}
