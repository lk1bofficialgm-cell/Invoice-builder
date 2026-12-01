"use client";

// The Command Base as a small 3D space station. The crew are figurines that
// walk to the room that matches what they're doing. Every room has a live
// screen with real numbers, and you can fly the camera to any room, agent or
// screen by tapping it.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DRenderer, CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ROOMS, STATIONS, station, type RoomId, type Status } from "@/lib/brain/stations";
import type { WorldAgent, StationOps } from "@/lib/brain/world";
import { buildRoom, commandDeck, DECK, type Kit } from "./station-rooms";
import * as LP from "./lab-props";
import { makeChibi, lookFor, poseFor, type Chibi } from "./chibi";
import { buildSpace, buildShell, buildDust, fadeTexture, glowTexture, makeAgentScreen, makeHoloMap, makeHoloStatus, type ScreenAgent } from "./station-parts";
import { crewModel, makeModelKit, type ModelLook } from "./lab-models";
import { labFontsReady } from "./lab-fonts";
import { BAD, GOOD, NO_DATA, makeDeskScreens, type DeskScreens, type ScreenQuality } from "./lab-screens";

type Props = {
  agents: WorldAgent[];
  reviews?: number;
  ops?: StationOps;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onFail: () => void;
  /** The view fills the whole window. */
  full?: boolean;
  onFull?: (full: boolean) => void;
};

// Rooms sit on a ring around the command deck.
const RING = 12.6;
const ROOM_IDS = Object.keys(ROOMS) as RoomId[];
function roomSpot(id: RoomId) {
  const a = (ROOMS[id].angle * Math.PI) / 180;
  // local +z of a room points at the center; the crew work facing outward (toward the machines)
  return { x: Math.cos(a) * RING, z: Math.sin(a) * RING, rot: Math.atan2(-Math.cos(a), -Math.sin(a)), face: Math.atan2(Math.cos(a), Math.sin(a)) };
}
const roomOf = (status: string) => station(status).room as RoomId;

const FIG_H = 2.7; // how tall a crew figurine stands
const DESK_H = 2.0; // the desk model, floor to the top of its monitors
const CHIBI_SCALE = 1.3; // the built-in character (agents without a figurine)
const ACCENT = "#8b5cf6";
const WALK_SPEED = 2.6;
const BLOOM = 0.4; // strength of the glow effect (desktop)
/** The crew never turn further than this away from the camera, so you always see a face. */
const MAX_TURN = 0.55;

/** Rooms where the crew stand a little to one side, so they don't hide the desk behind them. */
const STAND_ASIDE: Partial<Record<RoomId, number>> = { workshop: 0.7, comms: 0.35 };

/** How many stand side by side: the lounge is wide open, the work rooms have gear at the sides. */
const PER_ROW = (room: RoomId) => (room === "quarters" ? 4 : 2);

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

function ago(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** "$1,234.50" or "-$40.00" as a number, for bar lengths. */
const amount = (money: string) => Number(money.replace(/[^0-9.-]/g, "")) || 0;
const plural = (n: number, one: string, many = one + "s") => (n === 1 ? one : many);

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

/** Free everything a scene holds on the graphics card. */
function disposeScene(scene: THREE.Scene) {
  const seen = new Set<object>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
    for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      if (seen.has(mat)) continue;
      seen.add(mat);
      for (const v of Object.values(mat)) {
        const tex = v as THREE.Texture;
        if (tex?.isTexture && !seen.has(tex)) { seen.add(tex); tex.dispose(); }
      }
      mat.dispose();
    }
  });
}

type View = { tgt: THREE.Vector3; pos: THREE.Vector3 };
type Focus =
  | { kind: "overview" }
  | { kind: "center" }
  | { kind: "room"; id: RoomId }
  | { kind: "agent"; id: string }
  | { kind: "screen"; key: string };
type ScreenTarget = { mesh: THREE.Object3D; w: number; h: number; name: string; tilt?: number; agentId?: string };

type LabApi = {
  update: (a: WorldAgent[], sel: string | null, reviews: number, ops?: StationOps) => void;
  overview: () => void;
};

// ---------- the component ----------
export default function Lab3D({ agents, reviews = 0, ops, selected, onSelect, onFail, full = false, onFull }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<LabApi | null>(null);
  const [where, setWhere] = useState<string | null>(null);
  const propsRef = useRef({ onSelect, onFail, onFull, full });
  propsRef.current = { onSelect, onFail, onFull, full };

  useEffect(() => {
    const host = hostRef.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      propsRef.current.onFail();
      return;
    }
    // phones (narrow or tall) get the high overview and a lighter scene; the dashboard panel and desktop get more
    const small = host.clientWidth < 520 || host.clientHeight > host.clientWidth * 1.1;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = motion.matches;
    const onMotion = () => { still = motion.matches; };
    motion.addEventListener("change", onMotion);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    host.appendChild(renderer.domElement);
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const quality: ScreenQuality = { scale: small ? 1.25 : 2, anisotropy };

    const labels = new CSS2DRenderer();
    labels.setSize(host.clientWidth, host.clientHeight);
    Object.assign(labels.domElement.style, { position: "absolute", inset: "0", pointerEvents: "none" });
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    const space = buildSpace(scene);
    scene.fog = new THREE.FogExp2(0x070818, small ? 0.006 : 0.011);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envMap = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(small ? 50 : 40, host.clientWidth / host.clientHeight, 0.1, 400);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.autoRotate = false;
    controls.minDistance = 2.2;
    controls.maxDistance = 56;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.enablePan = true;
    controls.screenSpacePanning = true;
    controls.zoomSpeed = 1.1;

    // post effects: soft glow on screens and lights (desktop only, for speed)
    const composer = small ? null : new EffectComposer(renderer);
    let bloom: UnrealBloomPass | null = null;
    if (composer) {
      composer.addPass(new RenderPass(scene, camera));
      bloom = new UnrealBloomPass(new THREE.Vector2(host.clientWidth, host.clientHeight), BLOOM, 0.45, 0.9);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
    }

    // ---------- lights ----------
    scene.add(new THREE.HemisphereLight(0x9fb0ff, 0x0b0a18, 0.42));
    // the key light comes from the camera's side, so faces are lit
    const key = new THREE.DirectionalLight(0xf3ecff, 1.55);
    key.position.set(7, 22, 15);
    key.castShadow = true;
    key.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(key.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 1, far: 70 });
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.03;
    scene.add(key);
    // a cool light from behind picks out edges
    const rimLight = new THREE.DirectionalLight(0x6f8dff, 0.9);
    rimLight.position.set(-10, 9, -18);
    scene.add(rimLight);

    // ---------- station shell: round deck, curved windows, space outside ----------
    const floorTex = panelTexture(512, "#121529", "#232948", 4);
    const accent = new THREE.Color(ACCENT).getHex();
    buildShell(scene, floorTex, accent);
    // coloured lights so the deck edge glows
    for (const [x, z, c] of [[-14, -10, 0x8b5cf6], [14, -10, 0x3ff0ff], [0, 14, 0xff3fb4]] as const) {
      const l = new THREE.PointLight(c, z > 0 ? 8 : 12, 24, 1.6);
      l.position.set(x, 7.5, z);
      scene.add(l);
    }
    const glowTex = glowTexture();
    const fadeTex = fadeTexture();
    const dust = buildDust(scene, small ? 110 : 260, glowTex);

    // ---------- rooms ----------
    const anim: ((t: number, dt: number) => void)[] = [];
    const kit: Kit = { anim, screens: {}, desks: [], quality };
    const roomLights: Partial<Record<RoomId, THREE.PointLight>> = {};
    const roomLabels: Partial<Record<RoomId, HTMLDivElement>> = {};
    const roomGlow: Partial<Record<RoomId, { halo: THREE.MeshBasicMaterial; lane: THREE.MeshBasicMaterial; level: number; busy: boolean }>> = {};
    const pickRooms: THREE.Mesh[] = [];
    const screens = new Map<string, ScreenTarget>();
    const pickScreens: THREE.Object3D[] = [];
    function addScreen(key: string, s: ScreenTarget) {
      s.mesh.userData.screenKey = key;
      screens.set(key, s);
      if (!pickScreens.includes(s.mesh)) pickScreens.push(s.mesh);
    }

    function addLabel(text: string, color: string, parent: THREE.Object3D, y: number, icon: string) {
      const el = document.createElement("div");
      Object.assign(el.style, {
        display: "flex", alignItems: "center", gap: "5px",
        font: "600 10px/1 var(--font-mono, ui-monospace), monospace", letterSpacing: "0.12em", textTransform: "uppercase",
        color, padding: "3px 8px 3px 4px", background: "rgba(5,6,18,0.78)", border: `1px solid ${color}66`, whiteSpace: "nowrap",
        clipPath: "polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%)", transition: "opacity .3s",
      });
      const img = document.createElement("img");
      img.src = icon; img.alt = ""; img.width = 16; img.height = 16; img.draggable = false;
      img.onerror = () => img.remove();
      const name = document.createElement("span");
      name.textContent = text;
      el.append(img, name);
      const o = new CSS2DObject(el);
      // over the back of the room, clear of the crew standing at the front
      o.position.set(0, y, -2.3);
      parent.add(o);
      return el;
    }

    // Light pillars and stasis tubes between neighbouring rooms (lab kit)
    {
      const angs = ROOM_IDS.map((id) => ROOMS[id].angle).sort((a, b) => a - b);
      angs.forEach((a, i) => {
        const b = angs[(i + 1) % angs.length] + (i + 1 === angs.length ? 360 : 0);
        const mid = (((a + b) / 2) * Math.PI) / 180;
        const r = i % 3 === 0 ? 15.2 : 9.4;
        const prop = i % 3 === 0 ? LP.stasisTube(i % 2 ? "violet" : "cyan", 2.2) : LP.lightPillar(i % 2 ? "cyan" : "violet", 1.6);
        LP.place(scene, kit.anim, prop, Math.cos(mid) * r, Math.sin(mid) * r, -mid);
      });
    }

    const haloGeo = new THREE.CircleGeometry(5.6, 40);
    const laneGeo = new THREE.PlaneGeometry(0.2, 4.6);
    const roomProxyGeo = new THREE.CylinderGeometry(3.9, 3.9, 3.6, 12);
    const proxyMat = new THREE.MeshBasicMaterial();
    for (const id of ROOM_IDS) {
      const r = ROOMS[id];
      const spot = roomSpot(id);
      const g = buildRoom(id, r.color, kit);
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = spot.rot;
      if (!small) {
        const light = new THREE.PointLight(new THREE.Color(r.color), 0, 10, 1.8);
        light.position.set(0, 4.2, -1.2);
        g.add(light);
        roomLights[id] = light;
      }
      // a pool of the room's colour on the deck, and a light lane back to the command deck
      const halo = new THREE.MeshBasicMaterial({ map: glowTex, color: r.color, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
      const haloMesh = new THREE.Mesh(haloGeo, halo);
      haloMesh.rotation.x = -Math.PI / 2; haloMesh.position.y = 0.018; haloMesh.renderOrder = 1;
      g.add(haloMesh);
      const lane = new THREE.MeshBasicMaterial({ map: fadeTex, color: r.color, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
      const laneMesh = new THREE.Mesh(laneGeo, lane);
      laneMesh.rotation.x = -Math.PI / 2; laneMesh.position.set(0, 0.02, 3.9 + 2.3); laneMesh.renderOrder = 1;
      g.add(laneMesh);
      roomGlow[id] = { halo, lane, level: 0, busy: false };
      // what a tap on the room hits
      const proxy = new THREE.Mesh(roomProxyGeo, proxyMat);
      proxy.position.y = 1.8; proxy.visible = false; proxy.userData.roomId = id;
      g.add(proxy);
      pickRooms.push(proxy);
      roomLabels[id] = addLabel(r.name, r.color, g, 3.9, `/ui/rooms/${id}.webp`);
      scene.add(g);
      const s = kit.screens[id];
      if (s) addScreen(`room:${id}`, { mesh: s.mesh, w: s.w, h: s.h, name: `${r.name} screen` });
    }

    // ---------- the command deck: table, holo map of the station ----------
    const deck = commandDeck(scene, accent, kit);
    {
      const proxy = new THREE.Mesh(new THREE.CylinderGeometry(DECK.radius, DECK.radius, 4, 16), proxyMat);
      proxy.position.y = 2; proxy.visible = false; proxy.userData.center = true;
      scene.add(proxy);
      pickRooms.push(proxy);
    }
    const holoMap = makeHoloMap(ROOM_IDS.map((id) => ({ color: ROOMS[id].color, angle: ROOMS[id].angle })), RING, fadeTex);
    holoMap.group.position.y = DECK.height + DECK.tableHeight + 1.05;
    scene.add(holoMap.group);

    // ---------- wall of live agent screens + station status ----------
    const WALL_R = 16.2, WALL_Y = 5.8;
    const holo = makeHoloStatus(quality);
    scene.add(holo.group);
    addScreen("status", { mesh: holo.plane, w: 4.2, h: 2.1, name: "Station status" });
    const agentScreens = new Map<string, ReturnType<typeof makeAgentScreen>>();
    function placeWall(ids: string[]) {
      // center slot is the status display; agent screens fan out left and right
      const n = ids.length + 1;
      const w = Math.min(4.8, (2.55 * WALL_R) / n - 0.35);
      const step = (w + 0.35) / WALL_R;
      const slots = ids.map((_, i) => (i % 2 ? 1 : -1) * Math.ceil((i + 1) / 2));
      const angle = (k: number) => -Math.PI / 2 + k * step;
      holo.group.position.set(0, WALL_Y + 0.2, -WALL_R + 0.6);
      const hs = Math.min(1, (w + 0.3) / 4.2); // the status display fits its slot between the screens
      holo.group.scale.setScalar(hs);
      const st = screens.get("status");
      if (st) { st.w = 4.2 * hs; st.h = 2.1 * hs; }
      ids.forEach((id, i) => {
        const sc = agentScreens.get(id)!;
        const a = angle(slots[i]);
        sc.group.position.set(Math.cos(a) * WALL_R, WALL_Y, Math.sin(a) * WALL_R);
        sc.group.lookAt(0, WALL_Y - 2.2, 0);
        sc.group.scale.setScalar(w / 3.6);
        const t = screens.get(`agent:${id}`);
        if (t) { t.w = w; t.h = (w * 2.25) / 3.6; }
      });
    }

    // ---------- the crew ----------
    type Bot = {
      id: string; name: string; group: THREE.Group; pivot: THREE.Group; chibi: Chibi | null; fig: THREE.Group | null;
      target: THREE.Vector3; face: number; side: number; status: Status; phase: number; move: number; height: number;
      placed: boolean; turning: boolean; room: RoomId | "chief"; crowd: number; index: number; selected: boolean;
      tagEl: HTMLDivElement; labelEl: HTMLDivElement; badgeEl: HTMLElement; nameEl: HTMLSpanElement; moreEl: HTMLSpanElement; bubbleEl: HTMLDivElement; tagObj: CSS2DObject;
      ring: THREE.Mesh; disc: THREE.MeshBasicMaterial; discMesh: THREE.Mesh; halo: THREE.MeshBasicMaterial; proxy: THREE.Mesh;
      color: THREE.Color;
    };
    const bots = new Map<string, Bot>();
    const pickBots: THREE.Mesh[] = [];
    const models = makeModelKit({ lite: small, anisotropy });
    // figurines: toned down a touch where the glow effect is on, so pale hair doesn't flare; props give off a little light of their own
    const FIGURE_LOOK: ModelLook = small ? { glow: 0.1 } : { tint: 0.88, shine: 0.3 };
    const PROP_LOOK: ModelLook = { glow: 0.22 };
    let artOn = false; // figurines load after the first frames are on screen
    let loading = 0;
    /** A model from the kit, or null if its file isn't there. */
    const getModel = (file: string, look: ModelLook) => {
      loading++;
      return models.load(file, look).finally(() => { loading--; });
    };

    const discGeo = new THREE.CircleGeometry(1.15, 32);
    const discRingGeo = new THREE.RingGeometry(0.8, 0.86, 48);
    const selGeo = new THREE.RingGeometry(0.98, 1.08, 48);
    const botProxyGeo = new THREE.CylinderGeometry(0.75, 0.75, FIG_H + 0.3, 8);

    function makeBot(a: WorldAgent, slot: number): Bot {
      const group = new THREE.Group();
      const pivot = new THREE.Group();
      group.add(pivot);
      // the built-in character stands in until (or unless) this agent's figurine loads
      const chibi = makeChibi(a.name, lookFor(a.name, slot));
      chibi.group.scale.setScalar(CHIBI_SCALE);
      chibi.group.traverse((o) => {
        // only its bigger parts cast shadows
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        if (m.geometry.boundingSphere!.radius * CHIBI_SCALE < 0.2) m.castShadow = false;
      });
      if (!small) {
        // where the glow effect is on, pale clothes and hair would flare: take them down a touch
        const done = new Set<THREE.Material>();
        chibi.group.traverse((o) => {
          const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!m?.isMeshStandardMaterial || done.has(m)) return;
          done.add(m);
          m.envMapIntensity = 0.4;
          if (!m.emissiveIntensity || m.emissive.getHex() === 0) m.color.multiplyScalar(0.8);
        });
      }
      pivot.add(chibi.group);

      // hover disc under the feet, in the colour of the room they're working in
      const disc = new THREE.MeshBasicMaterial({ map: glowTex, color: ACCENT, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
      const discMesh = new THREE.Mesh(discGeo, disc);
      discMesh.rotation.x = -Math.PI / 2; discMesh.position.y = 0.035; discMesh.renderOrder = 2;
      const halo = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false });
      const haloMesh = new THREE.Mesh(discRingGeo, halo);
      haloMesh.rotation.x = -Math.PI / 2; haloMesh.position.y = 0.04; haloMesh.renderOrder = 2;
      group.add(discMesh, haloMesh);
      const ring = new THREE.Mesh(selGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, toneMapped: false, fog: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.visible = false; ring.renderOrder = 3;
      group.add(ring);
      const proxy = new THREE.Mesh(botProxyGeo, proxyMat);
      proxy.position.y = (FIG_H + 0.3) / 2; proxy.visible = false; proxy.userData.agentId = a.id;
      group.add(proxy);
      pickBots.push(proxy);

      // name tag + "what I'm doing" bubble
      const tagEl = document.createElement("div");
      Object.assign(tagEl.style, { display: "flex", flexDirection: "column", alignItems: "center", gap: "3px" });
      const bubbleEl = document.createElement("div");
      Object.assign(bubbleEl.style, {
        maxWidth: "190px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        font: "500 11px/1.3 var(--font-body, system-ui), sans-serif", color: "#f1effc", padding: "4px 9px",
        background: "linear-gradient(180deg, rgba(20,16,52,0.94), rgba(8,8,24,0.94))", borderLeft: "2px solid #3f3f46",
        clipPath: "polygon(0 0, calc(100% - 7px) 0, 100% 7px, 100% 100%, 0 100%)",
      });
      const labelEl = document.createElement("div");
      Object.assign(labelEl.style, {
        display: "flex", alignItems: "center", gap: "5px",
        font: "700 13px/1 var(--font-display, system-ui), sans-serif", letterSpacing: "0.08em", textTransform: "uppercase",
        color: "#fff", padding: "2px", background: "rgba(8,8,24,0.86)", border: "1px solid rgba(139,92,246,0.5)", borderRadius: "999px",
        whiteSpace: "nowrap",
      });
      const file = crewModel(a.name);
      let badge: HTMLElement;
      if (file) {
        const img = document.createElement("img");
        img.src = `/ui/crew/${file}.webp`; img.alt = ""; img.width = 18; img.height = 18; img.draggable = false;
        img.style.borderRadius = "50%";
        badge = img;
      } else {
        badge = document.createElement("span");
        badge.textContent = a.emoji || "🤖";
        Object.assign(badge.style, { display: "inline-grid", placeItems: "center", width: "18px", height: "18px", fontSize: "11px", lineHeight: "1" });
      }
      const nameEl = document.createElement("span");
      const moreEl = document.createElement("span");
      moreEl.style.paddingRight = "7px";
      labelEl.append(badge, nameEl, moreEl);
      tagEl.append(bubbleEl, labelEl);
      const tagObj = new CSS2DObject(tagEl);
      tagObj.center.set(0.5, 1);
      tagObj.position.y = 1.72 * CHIBI_SCALE + 0.3;
      group.add(tagObj);

      scene.add(group);
      const bot: Bot = {
        id: a.id, name: a.name, group, pivot, chibi, fig: null,
        target: new THREE.Vector3(), face: 0, side: Math.random() < 0.5 ? -1 : 1, status: "idle", phase: rand(0, 6), move: 0, height: 1.72 * CHIBI_SCALE,
        placed: false, turning: false, room: "quarters", crowd: 1, index: 0, selected: false,
        tagEl, labelEl, badgeEl: badge, nameEl, moreEl, bubbleEl, tagObj, ring, disc, discMesh, halo, proxy,
        color: new THREE.Color(ACCENT),
      };
      if (artOn) loadFigure(bot);
      return bot;
    }

    /** Swap the built-in character for the agent's figurine, if it has one and the file is there. */
    function loadFigure(b: Bot) {
      const file = crewModel(b.name);
      if (!file || b.fig) return;
      getModel(file, FIGURE_LOOK).then((m) => {
        if (!m || bots.get(b.id) !== b || b.fig) return;
        m.group.scale.setScalar(FIG_H);
        b.pivot.add(m.group);
        b.fig = m.group;
        b.height = FIG_H;
        if (b.chibi) {
          b.pivot.remove(b.chibi.group);
          freeObject(b.chibi.group);
          b.chibi = null;
        }
      });
    }
    function freeObject(o: THREE.Object3D) {
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        m.geometry?.dispose?.();
        for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
          for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
          mat.dispose();
        }
      });
    }
    function removeBot(b: Bot) {
      b.tagEl.remove();
      scene.remove(b.group);
      // figurines share their geometry and textures with the model kit; only the built-in character is ours to free
      if (b.chibi) freeObject(b.chibi.group);
      for (const m of [b.disc, b.halo, b.ring.material as THREE.Material]) m.dispose();
      const i = pickBots.indexOf(b.proxy);
      if (i >= 0) pickBots.splice(i, 1);
      bots.delete(b.id);
    }

    // ---------- desks: the desk model replaces the built-in bench in a few rooms ----------
    const deskScreens = new Map<RoomId, DeskScreens>();
    function loadDesks() {
      for (const d of kit.desks) {
        getModel("desk", PROP_LOOK).then((m) => {
          if (!m) return;
          m.group.scale.setScalar(DESK_H);
          d.slot.add(m.group);
          d.bench.visible = false;
          d.live.on = false;
          const ds = makeDeskScreens(d.color, quality);
          ds.group.scale.setScalar(DESK_H);
          d.slot.add(ds.group);
          deskScreens.set(d.room, ds);
          addScreen(`desk:${d.room}`, { mesh: ds.center, w: DESK_H * 1.36, h: DESK_H * 0.3, name: `${ROOMS[d.room].name} desk`, tilt: 0.3 });
          // a tap on any of the three monitors flies to the desk (someone is often standing in front of the middle one)
          for (const m of ds.group.children) { m.userData.screenKey = `desk:${d.room}`; if (!pickScreens.includes(m)) pickScreens.push(m); }
          redrawData();
        });
      }
    }

    // ---------- data on screens ----------
    let lastArgs: [WorldAgent[], string | null, number, StationOps | undefined] | null = null;
    const redrawData = () => { if (lastArgs) update(...lastArgs); };

    function drawRoomScreens(list: WorldAgent[], reviewCount: number, o?: StationOps) {
      const S = kit.screens;
      if (o) {
        const mIn = amount(o.monthIn), mOut = Math.abs(amount(o.monthOut)), top = Math.max(mIn, mOut);
        const profit = amount(o.monthProfit);
        const moved = top > 0;
        S.treasury?.draw({
          title: "This month",
          big: moved ? o.monthProfit : undefined, bigLabel: profit < 0 ? "loss so far" : "profit so far", tone: profit < 0 ? "bad" : profit > 0 ? "good" : undefined,
          rows: moved ? [
            { label: "Money in", value: o.monthIn, frac: mIn / top, color: GOOD },
            { label: "Money out", value: o.monthOut, frac: mOut / top, color: BAD },
          ] : [],
          empty: NO_DATA,
        });
        const maxP = Math.max(0, ...o.businesses.map((b) => Math.abs(amount(b.profit30))));
        S.factory?.draw({
          title: "Businesses",
          big: String(o.businesses.length), bigLabel: plural(o.businesses.length, "business", "businesses") + " running",
          rows: o.businesses.map((b) => ({ label: b.name, value: b.profit30, frac: maxP ? Math.abs(amount(b.profit30)) / maxP : 0, color: amount(b.profit30) < 0 ? BAD : GOOD })),
          note: o.businesses.length ? "Profit, last 30 days" : undefined,
          empty: NO_DATA,
        });
        const mail = o.inboxNew + o.inboxDrafted;
        S.comms?.draw({
          title: "Inbox",
          big: String(o.inboxNew), bigLabel: `new ${plural(o.inboxNew, "message")}`,
          rows: mail ? [{ label: "Replies drafted", value: `${o.inboxDrafted} of ${mail}`, frac: o.inboxDrafted / mail }] : [],
          empty: NO_DATA,
        });
        S.publishing?.draw({
          title: "Publishing queue",
          big: String(o.queued), bigLabel: `${plural(o.queued, "post")} waiting`,
          rows: o.nextPosts.map((p) => { const i = p.indexOf(" "); return { label: i > 0 ? p.slice(i + 1) : p, value: i > 0 ? p.slice(0, i) : undefined }; }),
          note: o.nextPosts.length ? "Next to go out" : undefined,
          empty: NO_DATA,
        });
        S.war?.draw({
          title: "War Room",
          big: String(o.plans), bigLabel: `open ${plural(o.plans, "plan")}`,
          split: [
            { label: "Keep", value: o.verdicts.keep, color: GOOD },
            { label: "Watch", value: o.verdicts.watch, color: "#fbbf24" },
            { label: "Pivot", value: o.verdicts.pivot, color: BAD },
          ],
          empty: NO_DATA,
        });
      }
      const waiting = list.filter((a) => a.status === "waiting");
      S.review?.draw({
        title: "Review Bay",
        big: String(reviewCount), bigLabel: `${plural(reviewCount, "thing")} waiting for your OK`, tone: reviewCount ? undefined : "good",
        rows: waiting.slice(0, 3).map((a) => ({ label: a.name, value: a.detail ? (a.detail.length > 34 ? a.detail.slice(0, 33).trimEnd() + "…" : a.detail) : undefined })),
        note: waiting.length ? "Waiting on you" : undefined,
      });
      const mem = [...list].sort((a, b) => (b.memories ?? 0) - (a.memories ?? 0));
      const total = list.reduce((n, a) => n + (a.memories ?? 0), 0);
      const most = mem[0]?.memories ?? 0;
      S.archives?.draw({
        title: "Archives",
        big: list.length ? total.toLocaleString("en-US") : undefined, bigLabel: `${plural(total, "memory", "memories")} kept`,
        rows: most ? mem.slice(0, 3).map((a) => ({ label: a.name, value: String(a.memories ?? 0), frac: (a.memories ?? 0) / most })) : [],
        empty: NO_DATA,
      });
    }

    // ---------- where everyone stands ----------
    const tmpV = new THREE.Vector3();
    const UP = new THREE.Vector3(0, 1, 0);
    const whereIs = (a: WorldAgent): RoomId | "chief" => (a.isBuilder && a.status !== "waiting" ? "chief" : roomOf(a.status));

    function update(list: WorldAgent[], sel: string | null, reviewCount: number, opsData?: StationOps) {
      lastArgs = [list, sel, reviewCount, opsData];
      const seen = new Set<string>();
      // group agents by the room they go to (the Station Chief stays at the command table)
      const groups: Partial<Record<RoomId | "chief", WorldAgent[]>> = {};
      for (const a of list) (groups[whereIs(a)] ??= []).push(a);
      for (const a of list) {
        seen.add(a.id);
        const b = bots.get(a.id) ?? makeBot(a, list.indexOf(a));
        bots.set(a.id, b);
        const st = (a.status in STATIONS ? a.status : "idle") as Status;
        const room = whereIs(a);
        const g = groups[room]!;
        const i = g.findIndex((x) => x.id === a.id);
        if (room === "chief") {
          // beside the command table (front right, then front left), so the table and its map stay in view
          const a = (i % 2 ? -1 : 1) * (0.72 + Math.floor(i / 2) * 0.75);
          b.target.set(Math.sin(a) * (DECK.tableRadius + 1.05), 0, Math.cos(a) * (DECK.tableRadius + 1.05));
          b.face = 0;
        } else if (room === "quarters" && g.length > 4) {
          // a big off-duty crowd fans out along the deck on the lounge side instead of bunching up in the room
          const mid = (ROOMS.quarters.angle * Math.PI) / 180;
          const two = g.length > 6;
          const outer = two ? Math.ceil(g.length / 2) : g.length;
          const inRing = i < outer ? i : i - outer;
          const count = i < outer ? outer : g.length - outer;
          const r = i < outer ? RING - 3.5 : RING - 6.3;
          const ang = mid + (inRing - (count - 1) / 2) * (2.6 / r);
          b.target.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
          b.face = Math.atan2(-Math.cos(ang), -Math.sin(ang));
        } else {
          const spot = roomSpot(room);
          // rows in front of the machines; a crowd makes more rows, each shifted half a step
          const perRow = PER_ROW(room);
          const gap = room === "quarters" ? 1.9 : 2.2;
          const row = Math.floor(i / perRow);
          const inRow = Math.min(perRow, g.length - row * perRow);
          const col = i % perRow;
          // neighbours stand a step apart in depth, so wide hair and props don't cut through each other
          tmpV.set((col - (inRow - 1) / 2) * gap + (STAND_ASIDE[room] ?? 0), 0, 1.3 + row * 1.7 + (col % 2 ? 0.55 : 0)).applyAxisAngle(UP, spot.rot);
          b.target.set(spot.x + tmpV.x, 0, spot.z + tmpV.z);
          // off-duty crew face the middle of the station; everyone else faces their machines
          b.face = room === "quarters" ? spot.rot : spot.face;
        }
        if (!b.placed) {
          // new on the deck: start where they belong instead of walking in from somewhere else
          b.group.position.copy(b.target);
          b.group.rotation.y = b.face;
          b.placed = true;
        }
        b.status = st;
        b.room = room;
        b.crowd = g.length;
        b.index = i;
        b.selected = sel === a.id;
        const info = station(st);
        b.color.set(room === "chief" ? ACCENT : info.color);
        b.disc.color.copy(b.color);
        b.halo.color.copy(b.color);
        b.nameEl.textContent = a.name;
        b.moreEl.textContent = ` · LV${a.level ?? 1}${room === "chief" ? " · Chief" : ""}`;
        b.labelEl.style.borderColor = b.selected ? "#fff" : `${room === "chief" ? ACCENT : info.color}99`;
        b.bubbleEl.textContent = a.detail || info.verb;
        b.bubbleEl.style.borderLeftColor = room === "chief" ? ACCENT : info.color;
        b.ring.visible = b.selected;
      }
      for (const b of [...bots.values()]) if (!seen.has(b.id)) removeBot(b);

      // live screens: one per agent
      let wallChanged = false;
      for (const a of list) {
        let sc = agentScreens.get(a.id);
        if (!sc) {
          sc = makeAgentScreen(quality);
          scene.add(sc.group);
          agentScreens.set(a.id, sc);
          addScreen(`agent:${a.id}`, { mesh: sc.panel, w: 3.6, h: 2.25, name: `${a.name}'s screen`, agentId: a.id });
          wallChanged = true;
        }
        const st = (a.status in STATIONS ? a.status : "idle") as Status;
        const info = station(st);
        const file = crewModel(a.name);
        const data: ScreenAgent = {
          name: a.name, emoji: a.emoji, role: a.role, verb: info.verb, station: STATIONS[st].name, color: info.color,
          detail: a.detail, log: a.log ?? [], memories: a.memories ?? 0, busy: st !== "idle", ago: ago(a.at), level: a.level ?? 1,
          badge: file ? `/ui/crew/${file}.webp` : undefined,
        };
        sc.draw(data);
        const t = screens.get(`agent:${a.id}`);
        if (t) t.name = `${a.name}'s screen`;
      }
      for (const [id, sc] of agentScreens) if (!seen.has(id)) {
        scene.remove(sc.group);
        freeObject(sc.group);
        agentScreens.delete(id);
        const key = `agent:${id}`;
        const t = screens.get(key);
        if (t) { pickScreens.splice(pickScreens.indexOf(t.mesh), 1); screens.delete(key); }
        if (focus.kind === "screen" && focus.key === key) goHome();
        wallChanged = true;
      }
      if (wallChanged) placeWall(list.map((a) => a.id));
      for (const [id, sc] of agentScreens) sc.group.position.y = WALL_Y + (sel === id ? 0.3 : 0);
      const crew = list.filter((a) => !a.isBuilder);
      holo.draw({ working: crew.filter((a) => a.status !== "idle" && a.status in STATIONS).length, total: crew.length, reviews: reviewCount });

      // rooms light up when someone is working in them
      const busy = new Set(list.filter((a) => whereIs(a) !== "chief" && a.status !== "idle").map((a) => roomOf(a.status)));
      for (const k of ROOM_IDS) {
        const on = busy.has(k);
        const light = roomLights[k];
        if (light) light.intensity = on ? 3.5 : 0;
        roomGlow[k]!.busy = on;
        const el = roomLabels[k];
        if (el) el.style.opacity = on ? "1" : "0.62";
      }
      holoMap.setBusy(ROOM_IDS.map((k) => busy.has(k)));

      // room screens and desk monitors show live station numbers
      drawRoomScreens(list, reviewCount, opsData);
      for (const [room, ds] of deskScreens) {
        const here = list.filter((a) => whereIs(a) === room);
        ds.draw(ROOMS[room].name, here.map((a) => {
          const info = station(a.status);
          return { name: a.name, verb: info.verb, detail: a.detail, log: a.log ?? [], color: info.color };
        }));
      }
      if (focus.kind === "agent" && !bots.has(focus.id)) goHome();
    }

    // ---------- camera: overview, and flights to rooms, agents and screens ----------
    let focus: Focus = { kind: "overview" };
    let flight: { tgt0: THREE.Vector3; off0: THREE.Spherical; get: () => View; k: number; dur: number } | null = null;
    let readFrom: THREE.Vector3 | null = null; // where the camera sits while reading a screen
    let following = false, wasMoving = false; // keeping a walking agent in frame
    const sphA = new THREE.Spherical(), offV = new THREE.Vector3(), tgtV = new THREE.Vector3();
    const tanV = () => Math.tan((camera.fov * Math.PI) / 360);

    /** The whole station, sized to the shape of the view. */
    function homeView(): View {
      const a = camera.aspect;
      const tall = THREE.MathUtils.clamp((1.35 - a) / 0.5, 0, 1); // 0 = wide panel, 1 = phone held upright
      const el = THREE.MathUtils.lerp(0.6, 1.08, tall);
      const dist = Math.max(16.6 / (tanV() * a), (17.5 * Math.sin(el) + 2.6) / tanV());
      const tgt = new THREE.Vector3(0, 1, 0.6);
      return { tgt, pos: new THREE.Vector3(0, Math.sin(el) * dist, Math.cos(el) * dist).add(tgt) };
    }
    /** How far back the camera must be for something w wide and h tall to fill `fill` of the view. */
    const fitDistance = (w: number, h: number, fill: number) => Math.max(h / 2 / tanV(), w / 2 / (tanV() * camera.aspect)) / fill;

    function roomView(id: RoomId): View {
      const s = roomSpot(id);
      const inward = new THREE.Vector3(-s.x, 0, -s.z).normalize();
      // a crowd stands in rows toward the middle of the station: step back to keep every row in view
      let here = 0;
      for (const b of bots.values()) if (b.room === id) here++;
      const extra = Math.max(0, Math.ceil(here / PER_ROW(id)) - 1);
      const tgt = new THREE.Vector3(s.x, 1.5, s.z).addScaledVector(inward, 0.8 + extra * 0.9);
      const dist = fitDistance(9.8 + extra * 1.6, 6.4 + extra * 2.2, 0.94);
      const el = THREE.MathUtils.lerp(0.54, 0.78, THREE.MathUtils.clamp((1.35 - camera.aspect) / 0.5, 0, 1)); // more top-down on a tall screen
      return { tgt, pos: tgt.clone().addScaledVector(inward, Math.cos(el) * dist).add(new THREE.Vector3(0, Math.sin(el) * dist, 0)) };
    }
    function centerView(): View {
      // the table, whoever stands at it, and the holo map above
      const tgt = new THREE.Vector3(0, 2.2, 0.9);
      const dist = fitDistance(9.4, 6.6, 0.92);
      return { tgt, pos: new THREE.Vector3(0, Math.sin(0.4) * dist, Math.cos(0.4) * dist).add(tgt) };
    }
    function agentView(b: Bot, travelling = false): View {
      const p = b.group.position;
      const tgt = new THREE.Vector3(p.x, p.y + b.height * 0.56, p.z);
      // look at them from the middle of the station (from the front for whoever is at the command table)
      const r = Math.hypot(p.x, p.z);
      const dir = r > DECK.radius + 0.5 ? new THREE.Vector3(-p.x / r, 0, -p.z / r) : new THREE.Vector3(0, 0, 1);
      // while they walk the camera rides higher and further back, clear of whatever they pass
      const dist = fitDistance(b.height * 0.9, b.height, travelling ? 0.3 : 0.56);
      const el = travelling ? 0.62 : 0.2;
      return { tgt, pos: tgt.clone().addScaledVector(dir, Math.cos(el) * dist).add(new THREE.Vector3(0, Math.sin(el) * dist, 0)) };
    }
    function screenView(s: ScreenTarget): View {
      const tgt = s.mesh.getWorldPosition(new THREE.Vector3());
      const n = s.mesh.getWorldDirection(new THREE.Vector3());
      // straight on (the wall screens lean forward, so those are read from slightly below)
      const flat = Math.hypot(n.x, n.z) || 1;
      const el = Math.max(Math.atan2(n.y, flat), -0.2) + (s.tilt ?? 0);
      const dist = Math.max(controls.minDistance + 0.05, fitDistance(s.w, s.h, 0.84));
      const dir = new THREE.Vector3((n.x / flat) * Math.cos(el), Math.sin(el), (n.z / flat) * Math.cos(el));
      const pos = tgt.clone().addScaledVector(dir, dist);
      pos.y = Math.max(pos.y, 0.6);
      return { tgt, pos };
    }
    function viewOf(f: Focus): View | null {
      if (f.kind === "room") return roomView(f.id);
      if (f.kind === "center") return centerView();
      if (f.kind === "agent") { const b = bots.get(f.id); return b ? agentView(b) : null; }
      if (f.kind === "screen") { const s = screens.get(f.key); return s ? screenView(s) : null; }
      return homeView();
    }
    function nameOf(f: Focus): string | null {
      if (f.kind === "room") return ROOMS[f.id].name;
      if (f.kind === "center") return "Command table";
      if (f.kind === "agent") return bots.get(f.id)?.name ?? null;
      if (f.kind === "screen") return screens.get(f.key)?.name ?? null;
      return null;
    }

    /** Stop any leftover spin from the last drag, so the controls and a flight never pull against each other. */
    function settleControls() {
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = true;
    }
    function jumpTo(v: View) {
      controls.target.copy(v.tgt);
      camera.position.copy(v.pos);
      camera.lookAt(v.tgt);
      settleControls();
    }
    function flyTo(f: Focus) {
      const v = viewOf(f);
      if (!v) return;
      focus = f;
      following = f.kind === "agent";
      setWhere(nameOf(f));
      settleControls();
      readFrom = null;
      if (still) { flight = null; jumpTo(v); readFrom = f.kind === "screen" ? v.pos.clone() : null; return; }
      const travel = camera.position.distanceTo(v.pos) + controls.target.distanceTo(v.tgt);
      flight = {
        tgt0: controls.target.clone(),
        off0: new THREE.Spherical().setFromVector3(offV.subVectors(camera.position, controls.target)),
        get: () => viewOf(f) ?? v,
        k: 0,
        dur: THREE.MathUtils.clamp(0.55 + travel / 42, 0.7, 1.7),
      };
    }
    function goHome() { flyTo({ kind: "overview" }); }
    controls.maxDistance = Math.max(56, homeView().pos.distanceTo(homeView().tgt) * 1.12);
    jumpTo(homeView());
    // grabbing the view always wins over a flight in progress
    const onGrab = () => {
      following = false;
      if (flight) { flight = null; settleControls(); }
    };
    controls.addEventListener("start", onGrab);

    function stepCamera(dt: number) {
      if (flight) {
        flight.k = Math.min(1, flight.k + dt / flight.dur);
        const e = ease(flight.k);
        const to = flight.get();
        sphA.setFromVector3(offV.subVectors(to.pos, to.tgt));
        const o = flight.off0;
        const radius = THREE.MathUtils.lerp(o.radius, sphA.radius, e);
        const phi = THREE.MathUtils.lerp(o.phi, sphA.phi, e);
        const theta = o.theta + wrapPi(sphA.theta - o.theta) * e;
        tgtV.lerpVectors(flight.tgt0, to.tgt, e);
        offV.setFromSphericalCoords(radius, phi, theta);
        controls.target.copy(tgtV);
        camera.position.copy(tgtV).add(offV);
        camera.lookAt(tgtV);
        if (flight.k >= 1) { flight = null; settleControls(); readFrom = focus.kind === "screen" ? to.pos.clone() : null; }
        return;
      }
      // keep the point you're looking at inside the station
      const t = controls.target;
      const r = Math.hypot(t.x, t.z);
      const k = r > 17 ? 17 / r : 1;
      tgtV.set(t.x * k, THREE.MathUtils.clamp(t.y, 0.4, 8), t.z * k).sub(t);
      if (tgtV.lengthSq() > 1e-8) { t.add(tgtV); camera.position.add(tgtV); }
      // the camera may look up at something high, but never drops below the deck
      const reach = camera.position.distanceTo(t) || 1;
      controls.maxPolarAngle = Math.min(1.78, Math.acos(THREE.MathUtils.clamp((0.45 - t.y) / reach, -1, 1)));
      controls.update();
    }

    // ---------- taps: a room, an agent or a screen ----------
    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const el = renderer.domElement;
    const setRay = (x: number, y: number) => {
      const r = el.getBoundingClientRect();
      ptr.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
    };
    const inside = (node: Element, x: number, y: number, pad = 4) => {
      const r = node.getBoundingClientRect();
      return r.width > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
    };
    /** What is under this point: a label first, then the nearest agent or screen, then the room behind it. */
    function pick(x: number, y: number): Focus | null {
      for (const b of bots.values()) if (inside(b.labelEl, x, y)) return { kind: "agent", id: b.id };
      for (const id of ROOM_IDS) { const l = roomLabels[id]; if (l && inside(l, x, y)) return { kind: "room", id }; }
      setRay(x, y);
      const hit = ray.intersectObjects([...pickBots, ...pickScreens], false)[0];
      if (hit) {
        const u = hit.object.userData;
        if (u.agentId && bots.has(u.agentId)) return { kind: "agent", id: u.agentId };
        if (u.screenKey && screens.has(u.screenKey)) return { kind: "screen", key: u.screenKey };
      }
      const room = ray.intersectObjects(pickRooms, false)[0];
      if (room) return room.object.userData.center ? { kind: "center" } : { kind: "room", id: room.object.userData.roomId };
      return null;
    }
    function tap(x: number, y: number) {
      const f = pick(x, y);
      if (!f) { propsRef.current.onSelect(null); return; }
      if (f.kind === "agent") propsRef.current.onSelect(f.id);
      if (f.kind === "screen") { const id = screens.get(f.key)?.agentId; if (id) propsRef.current.onSelect(id); }
      flyTo(f);
    }

    const down = new Map<number, { x: number; y: number; t: number }>();
    let clean = false; // true while exactly one finger or button has gone down and nothing else
    const onDown = (e: PointerEvent) => {
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      clean = down.size === 1;
    };
    const onUp = (e: PointerEvent) => {
      const d = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (!d || !clean || down.size) return;
      clean = false;
      if (e.button > 0 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || performance.now() - d.t > 600) return;
      tap(e.clientX, e.clientY);
    };
    const onCancel = (e: PointerEvent) => { down.delete(e.pointerId); clean = false; };
    let hoverAt: [number, number] | null = null;
    const onMove = (e: PointerEvent) => { if (e.pointerType === "mouse" && !down.size) hoverAt = [e.clientX, e.clientY]; };
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("pointermove", onMove);

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      // first back to the overview, then (if it fills the window) back to the page
      const home = homeView();
      const away = focus.kind !== "overview" || camera.position.distanceTo(home.pos) + controls.target.distanceTo(home.tgt) > 0.5;
      if (away) goHome();
      else if (propsRef.current.full) propsRef.current.onFull?.(false);
    };
    window.addEventListener("keydown", onKey);

    apiRef.current = { update, overview: goHome };

    // ---------- resize ----------
    let compact = host.clientWidth < 900; // little room: smaller room signs, and far-away agents show just a name
    const sizeLabels = () => {
      for (const id of ROOM_IDS) {
        const l = roomLabels[id];
        if (!l) continue;
        l.style.fontSize = compact && small ? "8px" : "10px";
        l.style.letterSpacing = compact && small ? "0.06em" : "0.12em";
      }
    };
    sizeLabels();
    const ro = new ResizeObserver(() => {
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      camera.aspect = w / h; camera.updateProjectionMatrix();
      renderer.setSize(w, h); labels.setSize(w, h); composer?.setSize(w, h);
      compact = w < 900;
      sizeLabels();
      const home = homeView();
      controls.maxDistance = Math.max(56, home.pos.distanceTo(home.tgt) * 1.12);
      // the view changed shape: frame the same thing again
      const v = viewOf(focus);
      if (v && !flight) jumpTo(v);
    });
    ro.observe(host);

    // ---------- loop ----------
    const clock = new THREE.Clock();
    let raf = 0;
    let frame = 0;
    const tmp = new THREE.Vector3();
    const AVOID = DECK.tableRadius + 0.85; // nobody walks through the command table
    const dots: { x: number; z: number; color: THREE.Color }[] = [];

    function stepBot(b: Bot, t: number, dt: number) {
      const p = b.group.position;
      tmp.subVectors(b.target, p); tmp.y = 0;
      const d = tmp.length();
      const walking = d > 0.06;
      if (walking) {
        tmp.divideScalar(d);
        const r = Math.hypot(p.x, p.z);
        if (r < AVOID + 0.4 && r > 0.001) {
          // slide around the table instead of through it
          const rx = p.x / r, rz = p.z / r;
          const inward = -(tmp.x * rx + tmp.z * rz);
          if (inward > 0) {
            tmp.x += rx * inward; tmp.z += rz * inward;
            if (tmp.lengthSq() < 0.04) tmp.set(-rz * b.side, 0, rx * b.side);
            tmp.normalize();
          }
        }
        p.addScaledVector(tmp, Math.min(d, WALK_SPEED * dt));
        const want = Math.atan2(tmp.x, tmp.z);
        b.group.rotation.y += wrapPi(want - b.group.rotation.y) * Math.min(1, dt * 10);
      } else {
        // at their station: face the machines, but turn enough that the camera sees a face
        const toCam = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
        const off = wrapPi(b.face - toCam);
        if (Math.abs(off) < Math.PI - 0.5) b.side = off < 0 ? -1 : 1;
        const want = Math.abs(off) > MAX_TURN ? toCam + b.side * MAX_TURN : b.face;
        const turn = wrapPi(want - b.group.rotation.y);
        b.turning = Math.abs(turn) > 0.03;
        b.group.rotation.y += turn * Math.min(1, dt * 4.5);
      }
      b.move += ((walking ? 1 : 0) - b.move) * Math.min(1, dt * 7);
      const working = b.status !== "idle";

      // (with motion turned down the built-in character holds its pose instead of fidgeting)
      if (b.chibi) b.chibi.animate(walking ? "walk" : poseFor(b.status), still ? 0 : t, dt, still ? 0 : b.phase);
      if (b.fig) {
        // figurines have no skeleton: breathe and sway at rest, hop and lean when travelling
        const rest = 1 - b.move;
        const m = still ? 0 : 1;
        const breath = Math.sin(t * 1.9 + b.phase) * 0.012 * rest * m;
        b.pivot.scale.set(1 - breath * 0.5, 1 + breath, 1 - breath * 0.5);
        b.pivot.position.y = Math.abs(Math.sin(t * 9.5 + b.phase)) * 0.085 * b.move * m;
        b.pivot.rotation.x = 0.17 * b.move + (working ? Math.sin(t * 2.3 + b.phase) * 0.022 * rest * m : 0);
        b.pivot.rotation.z = (Math.sin(t * 4.75 + b.phase) * 0.075 * b.move + Math.sin(t * 0.9 + b.phase) * 0.016 * rest) * m;
      }
      // hover disc: steady when off duty, pulsing while they work
      const pulse = working && !still ? Math.sin(t * 3.2 + b.phase) * 0.5 + 0.5 : 0.35;
      b.disc.opacity = working ? 0.45 + pulse * 0.4 : 0.22;
      b.halo.opacity = working ? 0.55 + pulse * 0.45 : 0.35;
      b.discMesh.scale.setScalar(working ? 0.92 + pulse * 0.2 : 0.85);
      if (b.selected && !still) b.ring.rotation.z = t;
      // step up onto the command deck
      const wantY = Math.hypot(p.x, p.z) < DECK.radius ? DECK.height : 0;
      p.y += (wantY - p.y) * Math.min(1, dt * 8);
    }

    function stepLabels() {
      for (const b of bots.values()) {
        const dist = camera.position.distanceTo(b.group.position);
        const focused = (focus.kind === "agent" && focus.id === b.id) || (focus.kind === "room" && focus.id === b.room) || (focus.kind === "center" && b.room === "chief");
        const near = b.selected || focused || !compact || dist < 17;
        // far away: just the name. Close up: badge, name and level.
        b.badgeEl.style.display = b.moreEl.style.display = near ? "" : "none";
        b.labelEl.style.fontSize = near ? (b.crowd > 3 && !b.selected ? "11px" : "13px") : "10px";
        b.labelEl.style.padding = near ? "2px" : "2px 6px";
        const roomy = b.crowd <= 3 || b.selected;
        b.bubbleEl.style.display = b.status !== "idle" && roomy && (b.selected || focused || dist < 15) ? "block" : "none";
        // crowded spots: tags on two heights so names don't pile up
        b.tagObj.position.y = b.height + 0.22 + (b.crowd > 4 ? (b.index % 3) * 0.55 : b.crowd > 1 && b.index % 2 ? 0.6 : 0);
      }
      // small parts appear as the camera comes near
      const reach = small ? 20 : 24;
      for (const d of details) {
        const show = camera.position.distanceTo(d.at) < reach;
        if (show !== d.shown) { d.shown = show; for (const m of d.parts) m.visible = show; }
      }
      // a screen you flew to is for reading: no signs in front of it, and no glow on its text
      const reading = focus.kind === "screen" && !flight && readFrom !== null && camera.position.distanceTo(readFrom) < 1.6;
      labels.domElement.style.visibility = reading ? "hidden" : "";
      // ...and nobody standing between you and it
      const cx = camera.position.x, cz = camera.position.z;
      const sx = controls.target.x - cx, sz = controls.target.z - cz;
      const len2 = sx * sx + sz * sz || 1;
      for (const b of bots.values()) {
        let clear = true;
        if (reading) {
          const p = b.group.position;
          const u = THREE.MathUtils.clamp(((p.x - cx) * sx + (p.z - cz) * sz) / len2, 0, 1);
          clear = Math.hypot(p.x - (cx + sx * u), p.z - (cz + sz * u)) > 1.7;
        }
        b.group.visible = clear;
      }
      if (bloom) bloom.strength += ((focus.kind === "screen" ? 0.1 : BLOOM) - bloom.strength) * 0.2;
      if (hoverAt) {
        el.style.cursor = pick(hoverAt[0], hoverAt[1]) ? "pointer" : "";
        hoverAt = null;
      }
    }

    // Keep the scene light to draw:
    //  - plain see-through glass (real refraction draws the whole scene a second time)
    //  - small parts cast no shadows
    //  - the smallest parts (chips, bottles, status lights...) are only drawn when the camera is near them
    const details: { at: THREE.Vector3; parts: THREE.Mesh[]; shown: boolean }[] = [];
    {
      const size = new THREE.Vector3();
      const noShadow = small ? 0.34 : 0.16, detail = small ? 0.2 : 0.12;
      scene.updateMatrixWorld(true);
      for (const top of scene.children) {
        if (top === holoMap.group || top === holo.group) continue;
        const parts: THREE.Mesh[] = [];
        top.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const mat = m.material as THREE.MeshPhysicalMaterial;
          if (mat?.isMeshPhysicalMaterial && mat.transmission > 0) mat.transmission = 0;
          if ((m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          m.getWorldScale(size);
          const r = m.geometry.boundingSphere!.radius * Math.max(size.x, size.y, size.z);
          if (r < noShadow) m.castShadow = false;
          if (r < detail && top !== scene && (top as THREE.Group).isGroup) parts.push(m);
        });
        if (parts.length > 3) {
          for (const m of parts) m.visible = false;
          details.push({ at: top.getWorldPosition(new THREE.Vector3()), parts, shown: false });
        }
      }
    }
    // shadows are redrawn every frame only while someone is walking
    renderer.shadowMap.autoUpdate = false;
    for (const f of anim) f(0, 0); // every prop gets its starting pose, even if motion is off
    renderer.info.autoReset = false;
    const stats = { calls: 0, triangles: 0, last: 0 }; // calls/triangles: the heaviest of the last few frames
    const loop = () => {
      renderer.info.reset();
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      if (!still) {
        for (const f of anim) f(t, dt);
        space.update(t);
        dust.update(t);
      }

      dots.length = 0;
      let walking = false;
      for (const b of bots.values()) {
        stepBot(b, t, dt);
        if (b.move > 0.03) walking = true;
        dots.push({ x: b.group.position.x, z: b.group.position.z, color: b.color });
      }
      if (walking || loading || frame % (small ? 4 : 2) === 0) renderer.shadowMap.needsUpdate = true;
      holoMap.setAgents(dots);
      holoMap.update(t, dt, camera, still);
      for (const k of ROOM_IDS) {
        const g = roomGlow[k]!;
        g.level += ((g.busy ? 1 : 0) - g.level) * Math.min(1, dt * 3);
        const beat = still ? 0.5 : Math.sin(t * 1.6 + ROOMS[k].angle) * 0.5 + 0.5;
        g.halo.opacity = 0.12 + g.level * (0.3 + beat * 0.12);
        g.lane.opacity = 0.18 + g.level * (0.5 + beat * 0.3);
      }

      // an agent you flew to stays in frame while it walks (until you grab the view yourself)
      if (focus.kind === "agent" && !flight && following) {
        const b = bots.get(focus.id);
        if (b && b.move > 0.08) {
          const v = agentView(b, true);
          const k = still ? 1 : 1 - Math.exp(-dt * 2.6);
          controls.target.lerp(v.tgt, k);
          camera.position.lerp(v.pos, k);
          wasMoving = true;
        } else if (b && wasMoving) {
          wasMoving = false;
          flyTo(focus); // arrived: settle into the close view again
        }
      }

      stepCamera(dt);
      holo.update(t, camera, still);
      if (frame % 4 === 0) stepLabels();
      if (composer) composer.render(); else renderer.render(scene, camera);
      labels.render(scene, camera);
      if (frame % 8 === 0) stats.calls = stats.triangles = 0;
      stats.calls = Math.max(stats.calls, renderer.info.render.calls); stats.triangles = Math.max(stats.triangles, renderer.info.render.triangles);
      stats.last = renderer.info.render.calls;
      frame++;
      raf = requestAnimationFrame(loop);
    };
    loop();

    // ---------- the art loads once the scene is up ----------
    const artTimer = window.setTimeout(() => {
      artOn = true;
      for (const b of bots.values()) loadFigure(b);
      loadDesks();
      getModel("table", PROP_LOOK).then((m) => { if (m) deck.setTable(m); });
    }, 60);
    let alive = true;
    labFontsReady().then(() => {
      if (!alive) return;
      // anything drawn before the fonts arrived is drawn again with them
      for (const s of Object.values(kit.screens)) s?.redraw();
      for (const s of agentScreens.values()) s.redraw();
      for (const s of deskScreens.values()) s.redraw();
      holo.redraw();
    });

    if (process.env.NODE_ENV !== "production") {
      // a handle for checking the scene from a test browser (development only)
      const project = (v: THREE.Vector3) => {
        const r = el.getBoundingClientRect();
        const q = v.clone().project(camera);
        return { x: r.left + ((q.x + 1) / 2) * r.width, y: r.top + ((1 - q.y) / 2) * r.height };
      };
      (host as unknown as { __lab3d: unknown }).__lab3d = {
        frame: () => frame,
        settled: () => !flight && artOn && !loading && [...bots.values()].every((b) => b.move < 0.02 && !b.turning),
        info: () => ({ ...stats, textures: renderer.info.memory.textures, geometries: renderer.info.memory.geometries, small }),
        focus: () => focus,
        cam: () => ({ dist: camera.position.distanceTo(controls.target), pos: camera.position.toArray().map((n) => +n.toFixed(2)), tgt: controls.target.toArray().map((n) => +n.toFixed(2)) }),
        figures: () => [...bots.values()].map((b) => ({ name: b.name, fig: !!b.fig })),
        point: (kind: string, id: string) => {
          if (kind === "room") { const s = roomSpot(id as RoomId); return project(new THREE.Vector3(s.x, 0.1, s.z)); }
          if (kind === "label") { const r = roomLabels[id as RoomId]!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
          if (kind === "center") return project(new THREE.Vector3(0, holoMap.group.position.y + 0.4, 0));
          if (kind === "agent") { const b = [...bots.values()].find((x) => x.name === id); return b ? project(b.group.position.clone().setY(b.height * 0.5)) : null; }
          if (kind === "wall") { const b = [...bots.values()].find((x) => x.name === id); const s = b && screens.get(`agent:${b.id}`); return s ? project(s.mesh.getWorldPosition(new THREE.Vector3())) : null; }
          if (kind === "screen") { const s = screens.get(id); return s ? project(s.mesh.getWorldPosition(new THREE.Vector3())) : null; }
          return null;
        },
        screens: () => [...screens.keys()],
      };
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(artTimer);
      ro.disconnect();
      motion.removeEventListener("change", onMotion);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("pointermove", onMove);
      window.removeEventListener("keydown", onKey);
      controls.removeEventListener("start", onGrab);
      controls.dispose();
      for (const b of [...bots.values()]) removeBot(b);
      disposeScene(scene);
      models.dispose();
      for (const g of [haloGeo, laneGeo, roomProxyGeo, discGeo, discRingGeo, selGeo, botProxyGeo]) g.dispose();
      proxyMat.dispose();
      glowTex.dispose(); fadeTex.dispose(); floorTex.dispose();
      envMap.dispose();
      pmrem.dispose();
      bloom?.dispose();
      composer?.dispose();
      renderer.dispose();
      host.innerHTML = "";
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    apiRef.current?.update(agents, selected, reviews, ops);
  }, [agents, selected, reviews, ops]);

  const hud = "pointer-events-auto whitespace-nowrap border bg-[#050612b3] px-2.5 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider backdrop-blur-sm transition sm:px-3 sm:py-2";
  return (
    <div className="absolute inset-0">
      <div ref={hostRef} data-lab3d className="absolute inset-0 z-0 touch-none" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-2 sm:p-3">
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" onClick={() => apiRef.current?.overview()} aria-label="Back to the overview of the whole station"
            className={`${hud} ${where ? "border-[var(--cyan)] text-[var(--cyan)] shadow-[0_0_14px_-4px_var(--cyan)] hover:bg-[var(--cyan)]/15" : "border-zinc-700 text-zinc-400 hover:text-zinc-200"}`}>
            {where ? "← Overview" : "Overview"}
          </button>
          {where && <span className="min-w-0 truncate border border-zinc-800 bg-[#050612b3] px-2.5 py-1.5 font-display text-sm font-bold uppercase leading-4 tracking-wider text-white sm:px-3 sm:py-2" aria-live="polite">{where}</span>}
        </div>
        {onFull && (
          <button type="button" onClick={() => onFull(!full)} className={`${hud} shrink-0 border-zinc-700 text-zinc-300 hover:text-white`}>
            {full ? "Close" : "Full screen"}
          </button>
        )}
      </div>
    </div>
  );
}
