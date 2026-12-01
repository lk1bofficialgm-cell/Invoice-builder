"use client";

// The Engine Lab as a full 3D room in the style of the owner's concept art:
// purple-grey panel walls with glowing strips, a big window onto space, a glowing door,
// desks with screens, stasis tubes, server racks, a robot arm, and the engine crew at work.
// The big wall screen shows the live roadmap; the side screen shows the speed tests.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import * as P from "./lab-props";
import { makeInfoScreen } from "./station-rooms";
import { makeChibi, lookFor, type Pose } from "./chibi";
import { modelBay } from "./model-bay";

type Props = {
  pct: number;
  tasks: { title: string; status: string; owner: string }[];
  bench: { renderer: string; device: string; fps: number; drawCalls: number }[];
  crew: { name: string; status: string; statusDetail: string }[];
};

const W = 15, D = 11, H = 4.2; // room size (meters)
const WALL = new THREE.MeshStandardMaterial({ color: 0x2e2652, roughness: 0.6, metalness: 0.35 });

function starfield() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  const grd = g.createLinearGradient(0, 0, 0, 256); grd.addColorStop(0, "#05031a"); grd.addColorStop(1, "#1a0b3a");
  g.fillStyle = grd; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + Math.random() * 0.7})`; const s = Math.random() < 0.08 ? 2 : 1; g.fillRect(Math.random() * 512, Math.random() * 256, s, s); }
  // a ringed planet
  g.fillStyle = "#6b4fd8"; g.beginPath(); g.arc(380, 150, 46, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "rgba(160,200,255,0.7)"; g.lineWidth = 4; g.beginPath(); g.ellipse(380, 150, 80, 16, -0.3, 0, Math.PI * 2); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function floorTex() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1d1838"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#241e46"; g.fillRect(6, 6, 116, 116); g.fillRect(134, 134, 116, 116);
  g.fillStyle = "#211b40"; g.fillRect(134, 6, 116, 116); g.fillRect(6, 134, 116, 116);
  g.strokeStyle = "rgba(63,240,255,0.18)"; g.lineWidth = 2; g.strokeRect(1, 1, 254, 254);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(W / 2, D / 2); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function nameTag(text: string, color: string) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "rgba(8,8,24,0.85)"; g.fillRect(0, 8, 256, 48);
  g.fillStyle = color; g.fillRect(0, 8, 4, 48);
  g.font = "600 26px 'Chakra Petch', system-ui, sans-serif"; g.fillStyle = "#fff"; g.textAlign = "center"; g.fillText(text.toUpperCase(), 130, 42);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false }));
  s.scale.set(1.3, 0.33, 1); s.renderOrder = 10;
  return s;
}

/** A wall section from x0 to x1 along the back (or a side, via rotation): panels, trims and glowing seams. */
function wall(len: number, withWindow = false, wx = 0) {
  const g = new THREE.Group();
  const M = P.LabMat;
  g.add(P.labBox(len, H, 0.3, WALL, 0, H / 2, 0, 0.05));
  g.add(P.labBox(len, 0.35, 0.42, M.dark, 0, 0.18, 0.06, 0.04)); // skirting
  g.add(P.labBox(len, 0.3, 0.42, M.dark, 0, H - 0.15, 0.06, 0.04)); // top trim
  g.add(P.labStrip(len - 0.4, 0.05, 0.02, M.cyan, 0, 0.42, 0.28));
  const n = Math.max(2, Math.round(len / 2.4));
  for (let i = 1; i < n; i++) { const x = -len / 2 + (i * len) / n; g.add(P.labBox(0.18, H - 0.5, 0.36, M.panelLight, x, H / 2, 0.05, 0.03)); g.add(P.labStrip(0.03, 1.2, 0.02, i % 2 ? M.violet : M.cyan, x, H - 1.1, 0.24)); }
  if (withWindow) {
    const ww = Math.min(len * 0.5, 4.6), wh = 1.7;
    const view = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), new THREE.MeshBasicMaterial({ map: starfield(), toneMapped: false }));
    view.position.set(wx, 2.15, 0.16); g.add(view);
    for (const [w2, h2, x, y] of [[ww + 0.3, 0.16, 0, 2.15 + wh / 2], [ww + 0.3, 0.16, 0, 2.15 - wh / 2], [0.16, wh, -ww / 2, 2.15], [0.16, wh, ww / 2, 2.15]] as const) g.add(P.labBox(w2, h2, 0.2, M.dark, wx + x, y, 0.2, 0.03));
    g.add(P.labStrip(ww, 0.04, 0.02, M.cyan, wx, 2.15 - wh / 2 - 0.12, 0.31));
    const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), P.LabMat.glass); glassPane.position.set(wx, 2.15, 0.22); g.add(glassPane);
  }
  return g;
}

/** Glowing sliding door. */
function door() {
  const g = new THREE.Group(); const M = P.LabMat;
  g.add(P.labBox(1.9, 2.9, 0.4, M.dark, 0, 1.45, 0, 0.08));
  const l = P.labBox(0.72, 2.4, 0.1, M.panel, -0.37, 1.25, 0.18, 0.03), r = P.labBox(0.72, 2.4, 0.1, M.panel, 0.37, 1.25, 0.18, 0.03);
  g.add(l, r);
  const glowMat = M.cyan.clone();
  const frame = new THREE.Group();
  for (const [w, h, x, y] of [[1.7, 0.06, 0, 2.55], [0.06, 2.5, -0.85, 1.3], [0.06, 2.5, 0.85, 1.3]] as const) frame.add(P.labStrip(w, h, 0.03, glowMat, x, y, 0.22));
  g.add(frame);
  g.add(P.labStrip(0.02, 2.3, 0.02, glowMat, 0, 1.25, 0.24));
  const panel = P.labBox(0.18, 0.3, 0.06, M.trim, 1.15, 1.3, 0.2, 0.02); g.add(panel); g.add(P.labStrip(0.1, 0.12, 0.02, M.violet, 1.15, 1.34, 0.24));
  return { group: g, update: (t: number) => { glowMat.emissiveIntensity = 1.8 + Math.sin(t * 2) * 0.6; } };
}

export function EngineLab3D(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const data = useRef(props);
  data.current = props;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { setFailed(true); return; }
    const small = el.clientWidth < 640;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = !small;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0918);
    scene.fog = new THREE.Fog(0x0b0918, 22, 45);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.35;

    const camera = new THREE.PerspectiveCamera(small ? 55 : 42, el.clientWidth / el.clientHeight, 0.1, 100);
    camera.position.set(small ? 7 : 8.5, small ? 10 : 8.2, small ? 15 : 13);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 1, -0.6);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 6; controls.maxDistance = 22;
    controls.minPolarAngle = 0.35; controls.maxPolarAngle = 1.3;
    // the front of the room is open (a cut-away), so keep the view on that side
    controls.minAzimuthAngle = -0.95; controls.maxAzimuthAngle = 1.05;

    const composer = small ? null : new EffectComposer(renderer);
    if (composer) {
      composer.addPass(new RenderPass(scene, camera));
      composer.addPass(new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), 0.4, 0.4, 0.88));
      composer.addPass(new OutputPass());
    }

    // ---------- lights ----------
    scene.add(new THREE.HemisphereLight(0x7a6cff, 0x080612, 0.3));
    const key = new THREE.DirectionalLight(0xd8d2ff, 0.9);
    key.position.set(5, 12, 9); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
    key.shadow.bias = -0.0005;
    scene.add(key);
    for (const [c, x, z] of [[0x3ff0ff, -4, -2], [0xa855f7, 4, -2], [0x3ff0ff, 3, 3], [0xa855f7, -4, 3]] as const) { const l = new THREE.PointLight(c, 3, 8, 1.8); l.position.set(x, 3.2, z); scene.add(l); }

    const anim: ((t: number, dt: number) => void)[] = [];
    const add = (p: P.Prop, x: number, z: number, ry = 0, s = 1) => P.place(scene, anim, p, x, z, ry, s);

    // ---------- shell: floor, back wall with window, side walls, door ----------
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.2, D), new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.35, metalness: 0.5 }));
    floor.position.y = -0.1; floor.receiveShadow = true; scene.add(floor);
    const edge = P.labStrip(W, 0.06, 0.04, P.LabMat.cyan, 0, 0.0, D / 2); scene.add(edge);
    const back = wall(W, true, -2.4); back.position.set(0, 0, -D / 2); scene.add(back);
    const left = wall(D); left.rotation.y = Math.PI / 2; left.position.set(-W / 2, 0, 0); scene.add(left);
    const right = wall(D); right.rotation.y = -Math.PI / 2; right.position.set(W / 2, 0, 0); scene.add(right);
    const dr = door(); dr.group.position.set(5.6, 0, -D / 2 + 0.2); scene.add(dr.group); anim.push((t) => dr.update(t));
    // ceiling light bars along the back
    for (const x of [-5, -1.5, 2, 5.5]) scene.add(P.labStrip(1.6, 0.06, 0.3, P.LabMat.blue, x, H - 0.3, -D / 2 + 0.5));

    // ---------- big wall screen with the live roadmap ----------
    const big = makeInfoScreen("#3ff0ff", 3.6, 1.9);
    big.mesh.position.set(1.6, 2.25, -D / 2 + 0.24); scene.add(big.mesh);
    scene.add(P.labBox(3.8, 2.1, 0.12, P.LabMat.trim, 1.6, 2.25, -D / 2 + 0.17, 0.03));
    const speed = makeInfoScreen("#a855f7", 1.6, 1.0);
    const stand = new THREE.Group(); stand.position.set(6.3, 0, 2.2); stand.rotation.y = -0.15; scene.add(stand);
    stand.add(P.labBox(0.14, 1.6, 0.14, P.LabMat.dark, 0, 0.8, 0, 0.03), P.labBox(0.6, 0.08, 0.5, P.LabMat.dark, 0, 0.04, 0, 0.02), P.labBox(1.7, 1.1, 0.08, P.LabMat.trim, 0, 2.05, 0, 0.02));
    speed.mesh.position.set(0, 2.05, 0.05); stand.add(speed.mesh);
    const paint = () => {
      const d = data.current;
      const doing = d.tasks.filter((t) => t.status === "doing"), next = d.tasks.filter((t) => t.status === "todo").slice(0, 3);
      big.draw("Engine Lab · next-gen WebGPU engine", [
        ...doing.map((t) => `▶ ${t.title} (${t.owner || "?"})`),
        ...next.map((t) => `· ${t.title}`),
      ], `${d.pct}% done`);
      const fps = (r: string) => d.bench.find((b) => b.renderer === r && b.fps > 0);
      const gl = fps("webgl"), gpu = fps("webgpu");
      speed.draw("Speed tests", [`Old engine: ${gl ? Math.round(gl.fps) + " fps" : "no test yet"}`, `New engine: ${gpu ? Math.round(gpu.fps) + " fps" : "no test yet"}`], gpu && gl ? `${gpu.fps >= gl.fps ? "+" : ""}${Math.round(((gpu.fps - gl.fps) / gl.fps) * 100)}%` : undefined);
    };
    paint();

    // ---------- furniture (concept-art props) ----------
    add(P.serverRack(2.6), -6.6, -4.6); add(P.serverRack(2.6), -5.6, -4.6); add(P.serverRack(2.2), -6.8, -3.5, Math.PI / 2);
    add(P.stasisTube("cyan", 2.4), 4.15, -4.6); add(P.stasisTube("violet", 2.4), 6.95, -4.6);
    add(P.shelf(), -6.95, -0.6, Math.PI / 2); add(P.chemBench(), -6.85, 1.9, Math.PI / 2);
    // Hikari's Model Bay: a capsule where a real model is built live from the subject in the scanning chair
    const bay = modelBay();
    bay.group.position.set(-2.6, 0, -0.9);
    scene.add(bay.group);
    add(P.holoGlobe(), 3.4, 2.6, 0, 1.2);
    add(P.monitorDesk(), 2.0, -2.9); add(P.monitorDesk(), -5.0, -3.0, 0.25);
    add(P.robotArm(), 4.9, -1.0, -0.6, 1.2); add(P.kiosk(), 6.6, -2.0, -Math.PI / 2);
    add(P.crate("cyan"), -6.4, 4.4, 0.3); add(P.crate("violet", 0.8), -6.4, 4.4, -0.2).position.y = 0.62; add(P.crate("violet"), 6.3, 4.3, -0.4);
    add(P.hazardBarrel(), -5.3, 4.6); add(P.hazardBarrel(), 5.2, 4.5);
    add(P.plant(), -6.9, -2.4); add(P.plant(), 6.9, 3.0);
    add(P.lightPillar("violet", 2.2), -2.0, 4.9); add(P.lightPillar("cyan", 2.2), 2.4, 4.9);
    add(P.securityCam(3.4), 7.0, -4.9, -0.8);

    // ---------- the engine crew at their stations ----------
    const spots: Record<string, { x: number; z: number; ry: number; pose: Pose }> = {
      Daichi: { x: 2.0, z: -2.1, ry: Math.PI, pose: "computer" },
      Tetsu: { x: -4.8, z: -2.2, ry: Math.PI + 0.25, pose: "computer" },
      Hikari: { x: -2.6 + bay.operator.x, z: -0.9 + bay.operator.z, ry: bay.operator.ry, pose: "interact" },
      Hayate: { x: 4.1, z: 0.2, ry: -2.4, pose: "lab" },
    };
    const colors: Record<string, string> = { Daichi: "#f97316", Tetsu: "#ffb020", Hikari: "#ff3fb4", Hayate: "#ef4444" };
    const bots: { c: ReturnType<typeof makeChibi>; pose: Pose; phase: number; name: string }[] = [];
    props.crew.forEach((a, i) => {
      const sp = spots[a.name]; if (!sp) return;
      const c = makeChibi(a.name, lookFor(a.name, i));
      c.group.position.set(sp.x, 0, sp.z); c.group.rotation.y = sp.ry;
      c.group.traverse((o) => { o.castShadow = true; });
      const tag = nameTag(a.name, colors[a.name] ?? "#a78bfa"); tag.position.set(0, 2.25, 0); c.group.add(tag);
      scene.add(c.group);
      bots.push({ c, pose: sp.pose, phase: i * 1.7, name: a.name });
    });

    // ---------- resize + loop ----------
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return;
      camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); composer?.setSize(w, h);
    });
    ro.observe(el);
    const clock = new THREE.Clock();
    let raf = 0, repaint = 0;
    const hikariHand = new THREE.Vector3();
    const loop = () => {
      const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
      for (const f of anim) f(t, dt);
      for (const b of bots) b.c.animate(b.pose, t, dt, b.phase);
      // the beam comes from Hikari's right hand
      const hk = bots.find((b) => b.name === "Hikari");
      if (hk) hk.c.arms[1]?.getWorldPosition(hikariHand);
      bay.update(t, dt, hk ? hikariHand.setY(hikariHand.y - 0.35) : undefined);
      if ((repaint += dt) > 5) { repaint = 0; paint(); }
      controls.update();
      if (composer) composer.render(); else renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); pmrem.dispose(); bay.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        // shared prop materials are reused across mounts: only dispose per-room ones (those with a map or cloned)
        mats.forEach((x) => { if ((x as THREE.MeshBasicMaterial).map) x.dispose(); });
      });
      composer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (failed) return null;
  return (
    <div className="card relative overflow-hidden p-0">
      <div ref={host} className="h-[380px] w-full sm:h-[460px] lg:h-[540px]" aria-label="3D view of the Engine Lab with the engine crew at work" role="img" />
      <div className="pointer-events-none absolute left-3 top-3 font-mono text-[10px] tracking-widest text-cyan-300/80">● LIVE · drag to look around · scroll or pinch to zoom</div>
    </div>
  );
}
