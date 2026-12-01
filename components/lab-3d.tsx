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
import { ROOMS, STATIONS, station, type RoomId, type Status } from "@/lib/brain/stations";
import type { WorldAgent, StationOps } from "@/lib/brain/world";
import { buildRoom, chiefPlatform, type Kit } from "./station-rooms";
import * as LP from "./lab-props";
import { makeChibi, lookFor, poseFor, type Chibi } from "./chibi";
import { buildSpace, buildShell, lobbyBeams, makeAgentScreen, makeHoloStatus, type ScreenAgent } from "./station-parts";

type Props = {
  agents: WorldAgent[];
  reviews?: number;
  ops?: StationOps;
  selected: string | null;
  onSelect: (id: string | null) => void;
  onFail: () => void;
};

// Rooms sit on a ring around the Station Chief's platform.
const RING = 12.6;
function roomSpot(id: RoomId) {
  const a = (ROOMS[id].angle * Math.PI) / 180;
  // local +z of a room points at the center; robots face outward (toward the machines)
  return { x: Math.cos(a) * RING, z: Math.sin(a) * RING, rot: Math.atan2(-Math.cos(a), -Math.sin(a)), face: Math.atan2(Math.cos(a), Math.sin(a)) };
}
const roomOf = (status: string) => station(status).room as RoomId;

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

// ---------- the component ----------
export default function Lab3D({ agents, reviews = 0, ops, selected, onSelect, onFail }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ update: (a: WorldAgent[], sel: string | null, reviews: number, ops?: StationOps) => void } | null>(null);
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
    // phones (narrow or tall) get the high overview; the dashboard panel and desktop get a closer view
    const small = host.clientWidth < 520 || host.clientHeight > host.clientWidth * 1.1;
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
    if (small) camera.position.set(0, 46, 24); else camera.position.set(0, 16.5, 23.5);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, 0.5);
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
    const beams = lobbyBeams(scene, 0, 0, 0x8b5cf6);

    // ---------- rooms ----------
    const anim: ((t: number, dt: number) => void)[] = [];
    const kit: Kit = { anim, screens: {} };
    const roomLights: Partial<Record<RoomId, THREE.PointLight>> = {};
    const roomLabels: Partial<Record<RoomId, HTMLDivElement>> = {};

    function addLabel(text: string, color: string, parent: THREE.Object3D, y: number) {
      const el = document.createElement("div");
      el.textContent = text;
      Object.assign(el.style, {
        font: "600 10px/1 var(--font-mono, ui-monospace), monospace", letterSpacing: "0.14em", textTransform: "uppercase",
        color, padding: "3px 7px", background: "rgba(5,6,18,0.72)", border: `1px solid ${color}66`, whiteSpace: "nowrap",
        clipPath: "polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%)",
      });
      const o = new CSS2DObject(el);
      o.position.set(0, y, 0);
      parent.add(o);
      return el;
    }

    // Light pillars and stasis tubes between neighbouring rooms (lab kit)
    {
      const angs = (Object.keys(ROOMS) as RoomId[]).map((id) => ROOMS[id].angle).sort((a, b) => a - b);
      angs.forEach((a, i) => {
        const b = angs[(i + 1) % angs.length] + (i + 1 === angs.length ? 360 : 0);
        const mid = (((a + b) / 2) * Math.PI) / 180;
        const r = i % 3 === 0 ? 15.2 : 9.4;
        const prop = i % 3 === 0 ? LP.stasisTube(i % 2 ? "violet" : "cyan", 2.2) : LP.lightPillar(i % 2 ? "cyan" : "violet", 1.6);
        LP.place(scene, kit.anim, prop, Math.cos(mid) * r, Math.sin(mid) * r, -mid);
      });
    }

    for (const id of Object.keys(ROOMS) as RoomId[]) {
      const r = ROOMS[id];
      const spot = roomSpot(id);
      const g = buildRoom(id, r.color, kit);
      g.position.set(spot.x, 0, spot.z);
      g.rotation.y = spot.rot;
      const light = new THREE.PointLight(new THREE.Color(r.color), 0, 9, 1.8);
      light.position.set(0, 3, 0);
      g.add(light);
      roomLights[id] = light;
      roomLabels[id] = addLabel(`${r.icon} ${r.name}`, r.color, g, 3.9);
      scene.add(g);
    }
    chiefPlatform(scene, accent, kit);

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
      id: string; group: THREE.Group; chibi: Chibi;
      target: THREE.Vector3; face: number; status: Status; phase: number;
      labelEl: HTMLDivElement; bubbleEl: HTMLDivElement; ring: THREE.Mesh; tagObj: CSS2DObject;
    };
    const bots = new Map<string, Bot>();

    function makeBot(a: WorldAgent, slot: number): Bot {
      // a chibi anime-style agent in a techwear hoodie
      // every crew slot gets its own hairstyle, outfit, accessory and colors
      const chibi = makeChibi(a.name, lookFor(a.name, slot));
      const group = chibi.group;
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, toneMapped: false }));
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
      const tagObj = new CSS2DObject(tag); tagObj.position.y = 2.15; group.add(tagObj);

      group.scale.setScalar(1.3);
      const spot = roomSpot("quarters");
      group.position.set(spot.x * 0.8 + rand(-1, 1), 0, spot.z * 0.8 + rand(-1, 1));
      scene.add(group);
      return {
        id: a.id, group, chibi, target: group.position.clone(), face: 0,
        status: "idle", phase: rand(0, 6), labelEl, bubbleEl, ring, tagObj,
      };
    }

    const tmpV = new THREE.Vector3();
    function update(list: WorldAgent[], sel: string | null, reviewCount: number, opsData?: StationOps) {
      const seen = new Set<string>();
      // group agents by the room they go to (the Station Chief stays in the middle)
      const groups: Partial<Record<RoomId | "chief", WorldAgent[]>> = {};
      const where = (a: WorldAgent): RoomId | "chief" => (a.isBuilder && a.status !== "waiting" ? "chief" : roomOf(a.status));
      for (const a of list) (groups[where(a)] ??= []).push(a);
      for (const a of list) {
        seen.add(a.id);
        const b = bots.get(a.id) ?? makeBot(a, list.indexOf(a));
        bots.set(a.id, b);
        const st = (a.status in STATIONS ? a.status : "idle") as Status;
        const room = where(a);
        const g = groups[room]!;
        const i = g.findIndex((x) => x.id === a.id);
        if (room === "chief") {
          b.target.set((i - (g.length - 1) / 2) * 1.2, 0, 0.3);
          b.face = 0;
        } else if (room === "quarters") {
          // hang out around the poker table and the bar
          const spot = roomSpot(room);
          const seats: [number, number, number][] = [[-0.9, 0.85, Math.PI], [-2.0, -0.3, Math.PI / 2], [0.2, -0.3, -Math.PI / 2], [0.6, -1.15, Math.PI], [1.4, -1.15, Math.PI], [2.2, -1.15, Math.PI], [-0.9, -1.45, 0]];
          const [lx, lz, lf] = seats[i % seats.length];
          tmpV.set(lx + (i >= seats.length ? 0.4 : 0), 0, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), spot.rot);
          b.target.set(spot.x + tmpV.x, 0, spot.z + tmpV.z);
          b.face = spot.rot + lf;
        } else {
          const spot = roomSpot(room);
          // a row in front of the machines; crowds make a second row
          const perRow = 3;
          const row = Math.floor(i / perRow);
          const inRow = Math.min(perRow, g.length - row * perRow);
          const col = i % perRow;
          tmpV.set((col - (inRow - 1) / 2) * 1.35, 0, 1.3 + row * 1.2).applyAxisAngle(new THREE.Vector3(0, 1, 0), spot.rot);
          b.target.set(spot.x + tmpV.x, 0, spot.z + tmpV.z);
          b.face = spot.face;
        }
        b.status = st;
        b.labelEl.textContent = `${a.emoji} ${a.name} · LV${a.level ?? 1}${room === "chief" ? " · CHIEF" : ""}`;
        b.bubbleEl.textContent = a.detail || station(st).verb;
        b.bubbleEl.style.borderLeftColor = room === "chief" ? "#8b5cf6" : station(st).color;
        // bubbles only when there's room (or for the robot you tapped)
        const roomy = g.length <= 2 || sel === a.id;
        b.bubbleEl.style.display = st !== "idle" && roomy ? "block" : "none";
        b.ring.visible = sel === a.id;
        // crowded spots: smaller tags on two heights so names don't pile up
        const crowded = g.length > 2;
        b.labelEl.style.fontSize = crowded ? "9px" : "11px";
        b.tagObj.position.y = crowded && i % 2 ? 2.6 : 2.15;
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
        const st = (a.status in STATIONS ? a.status : "idle") as Status;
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
      holo.draw({ working: crew.filter((a) => a.status !== "idle" && a.status in STATIONS).length, total: crew.length, reviews: reviewCount });
      const busy = new Set(list.filter((a) => where(a) !== "chief").map((a) => roomOf(a.status)));
      for (const k of Object.keys(ROOMS) as RoomId[]) {
        roomLights[k]!.intensity = busy.has(k) && k !== "quarters" ? 14 : 0;
        const el = roomLabels[k];
        if (el) el.style.opacity = busy.has(k) ? "1" : "0.6";
      }
      // room screens show live station numbers
      if (opsData) {
        const o = opsData;
        kit.screens.factory?.draw("Businesses", o.businesses.length ? o.businesses.map((b) => `${b.name}  ${b.profit30}`) : ["No businesses yet"], `${o.businesses.length}`);
        kit.screens.treasury?.draw("This month", [`In   ${o.monthIn}`, `Out  ${o.monthOut}`], o.monthProfit);
        kit.screens.comms?.draw("Inbox", [`${o.inboxDrafted} drafts ready`], `${o.inboxNew} new`);
        kit.screens.publishing?.draw("Queue", o.nextPosts.length ? o.nextPosts : ["Nothing scheduled"], `${o.queued}`);
        kit.screens.war?.draw("Verdicts", [`Keep ${o.verdicts.keep} · Watch ${o.verdicts.watch}`, `Pivot ${o.verdicts.pivot} · Open plans ${o.plans}`]);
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
    const tmp = new THREE.Vector3();
    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05);
      const t = clock.elapsedTime;
      for (const f of anim) f(t, dt);
      space.update(t);
      beams.update(t);
      holo.update(t, camera);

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
          b.chibi.animate("walk", t, dt, b.phase);
        } else {
          b.group.rotation.y += Math.atan2(Math.sin(b.face - b.group.rotation.y), Math.cos(b.face - b.group.rotation.y)) * Math.min(1, dt * 6);
          b.chibi.animate(poseFor(b.status), t, dt, b.phase);
        }
        b.ring.rotation.z = t;
        // stand on the Station Chief's platform when in the middle
        const wantY = Math.hypot(p.x, p.z) < 2.1 ? 0.4 : 0;
        p.y += (wantY - p.y) * Math.min(1, dt * 8);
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
    apiRef.current?.update(agents, selected, reviews, ops);
  }, [agents, selected, reviews, ops]);

  return <div ref={hostRef} className="absolute inset-0 touch-none" />;
}
