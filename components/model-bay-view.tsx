"use client";

// Full-screen live view of Hikari's Model Bay with a cinematic camera and a live HUD.
// ?capture=1 turns off the clock so a recorder can step frames one by one (for smooth videos).

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import * as P from "./lab-props";
import { modelBay, type BayState } from "./model-bay";
import { makeChibi, lookFor } from "./chibi";

const STARS = (n: number) => "★".repeat(n) + "☆".repeat(Math.max(0, 5 - n));

export function ModelBayView() {
  const host = useRef<HTMLDivElement>(null);
  const [hud, setHud] = useState<BayState | null>(null);
  const [auto, setAuto] = useState(true);
  const [paused, setPaused] = useState(false);
  const ctl = useRef({ auto: true, paused: false, next: () => {} });
  ctl.current.auto = auto; ctl.current.paused = paused;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const capture = new URLSearchParams(location.search).has("capture");
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: capture });
    const small = el.clientWidth < 640;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.85;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07061a);
    scene.fog = new THREE.Fog(0x07061a, 12, 30);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
    (scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.35;

    const camera = new THREE.PerspectiveCamera(small ? 52 : 38, el.clientWidth / el.clientHeight, 0.05, 80);
    camera.position.set(4, 3, 7);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 2.5; controls.maxDistance = 14;
    controls.maxPolarAngle = 1.45; controls.target.set(0.6, 1.4, 0);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(el.clientWidth, el.clientHeight), small ? 0.28 : 0.34, 0.4, 0.92));
    composer.addPass(new OutputPass());

    // lights
    scene.add(new THREE.HemisphereLight(0x7a6cff, 0x070512, 0.35));
    const key = new THREE.DirectionalLight(0xe0dcff, 1.1); key.position.set(4, 9, 6); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 }); key.shadow.bias = -0.0005;
    scene.add(key);
    const rim = new THREE.PointLight(0xa855f7, 5, 10, 1.6); rim.position.set(-3, 3, -2); scene.add(rim);
    const rim2 = new THREE.PointLight(0x3ff0ff, 4, 10, 1.6); rim2.position.set(4, 2.5, 3); scene.add(rim2);

    const anim: ((t: number, dt: number) => void)[] = [];
    // floor + backdrop
    const fl = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x15122c, roughness: 0.35, metalness: 0.6 }));
    fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
    const grid = new THREE.GridHelper(28, 56, 0x3a2f7a, 0x241e4a); (grid.material as THREE.Material).transparent = true; (grid.material as THREE.Material).opacity = 0.5; grid.position.y = 0.002; scene.add(grid);
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * 0.95 + (i / 8) * Math.PI * 1.1;
      const x = Math.cos(a) * 8 + 0.8, z = Math.sin(a) * 8;
      const p = i % 3 === 1 ? P.serverRack(2.6) : i % 3 === 0 ? P.lightPillar(i % 2 ? "cyan" : "violet", 3) : P.stasisTube(i % 2 ? "violet" : "cyan", 2.6);
      P.place(scene, anim, p, x, z, -a - Math.PI / 2);
    }

    // the bay + Hikari
    const bay = modelBay();
    scene.add(bay.group);
    ctl.current.next = () => bay.next();
    const hikari = makeChibi("Hikari", lookFor("Hikari", 2));
    hikari.group.position.set(bay.operator.x, 0.14, bay.operator.z);
    hikari.group.rotation.y = bay.operator.ry;
    hikari.group.traverse((o) => { o.castShadow = true; });
    scene.add(hikari.group);
    const hand = new THREE.Vector3();

    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); composer.setSize(w, h); });
    ro.observe(el);

    // cinematic camera: slow orbit that leans in on the part being worked on
    const camT = new THREE.Vector3(0.6, 1.4, 0), camWant = new THREE.Vector3();
    let t = 0, hudT = 0;
    const frame = (dt: number) => {
      if (!ctl.current.paused) {
        t += dt;
        for (const f of anim) f(t, dt);
        hikari.animate("interact", t, dt, 0.3);
        hikari.arms[1]?.getWorldPosition(hand); hand.y -= 0.35;
        bay.update(t, dt, hand);
      }
      const st = bay.state();
      if (ctl.current.auto) {
        camT.lerp(st.focus.y > 0.2 ? st.focus : camT, 1 - Math.exp(-dt * 1.5));
        // stay in front (open side), swinging gently left-right, closer for detail work
        const a = -0.35 + Math.sin(t * 0.1) * 0.45;
        const close = st.step.startsWith("Sculpt") || st.step.startsWith("Paint") ? 5.0 : st.step.startsWith("Build") ? 6.6 : st.step.startsWith("Scan") ? 7.6 : 6.8;
        camWant.set(camT.x + Math.sin(a) * close, Math.max(1.6, camT.y + 0.9 + Math.sin(t * 0.21) * 0.35), camT.z + Math.cos(a) * close);
        camera.position.lerp(camWant, 1 - Math.exp(-dt * 1.2));
        camera.lookAt(camT); controls.target.copy(camT);
      } else controls.update();
      composer.render();
      if ((hudT += dt) > 0.25) { hudT = 0; setHud(st); }
    };

    let raf = 0;
    const clock = new THREE.Clock();
    if (capture) {
      (window as unknown as { __bay: unknown }).__bay = { frame: (dt: number) => frame(dt), ready: true };
    } else {
      const loop = () => { frame(Math.min(clock.getDelta(), 0.05)); raf = requestAnimationFrame(loop); };
      loop();
    }

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); pmrem.dispose(); bay.dispose(); composer.dispose();
      renderer.dispose(); renderer.domElement.remove();
    };
  }, []);

  const fullscreen = () => { const e = host.current?.parentElement; if (e && !document.fullscreenElement) e.requestFullscreen?.(); else document.exitFullscreen?.(); };
  const s = hud;
  return (
    <div className="relative h-[calc(100dvh-4rem)] w-full overflow-hidden bg-[#07061a] md:h-[calc(100dvh-2rem)]">
      <div ref={host} className="absolute inset-0" role="img" aria-label="Hikari building a 3D model live in the Model Bay capsule" />
      {/* top: step + progress */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#07061a]/90 to-transparent" />
      <div className="pointer-events-none absolute left-1/2 top-3 w-[min(560px,92vw)] -translate-x-1/2 text-center">
        <div className="font-mono text-[10px] tracking-widest text-cyan-300/80">● LIVE · HIKARI&apos;S MODEL BAY</div>
        <div className="mt-1 font-display text-2xl font-bold text-white md:text-3xl">{s?.step ?? "Starting up…"}</div>
        <div className="mt-2 h-2 w-full bg-white/10"><div className="h-2 transition-all" style={{ width: `${s?.pct ?? 0}%`, background: "linear-gradient(90deg,#a855f7,#3ff0ff)" }} /></div>
        <div className="mt-1 font-mono text-[11px] text-zinc-300">{s ? `${s.pct}% · parts ${s.parts}/${s.total} · ${s.tris.toLocaleString()} tris · ${s.strokes} sculpt strokes · ${s.paints} paints` : ""}</div>
      </div>
      {/* left: subject card */}
      {s && (
        <div className="pointer-events-none absolute left-3 top-24 hidden w-64 border border-violet-400/30 bg-[#0d0a24]/80 p-3 backdrop-blur md:block">
          <div className="font-mono text-[10px] tracking-widest text-violet-300">SUBJECT #{s.cycle}</div>
          <div className="font-display text-2xl font-bold text-white">{s.subject.name}</div>
          <div className="text-xs text-zinc-400">{s.subject.faction} · {s.subject.attack}</div>
          <div className="mt-1 font-mono text-xs text-amber-300">{STARS(s.subject.threat)} <span className="text-zinc-400">threat</span></div>
          <div className="font-mono text-xs text-zinc-300">HP {s.subject.hp} · {s.subject.h} m tall</div>
          <p className="mt-2 text-xs italic text-zinc-300">{s.subject.lore}</p>
        </div>
      )}
      {/* right: live build log */}
      {s && (
        <div className="pointer-events-none absolute right-3 top-24 hidden max-h-[55vh] w-72 overflow-hidden border border-cyan-400/30 bg-[#0d0a24]/80 p-3 backdrop-blur md:block">
          <div className="mb-1 font-mono text-[10px] tracking-widest text-cyan-300">BUILD LOG</div>
          <ul className="space-y-0.5 font-mono text-[11px] leading-snug text-zinc-200">
            {s.log.slice(-16).map((l, i) => <li key={i + l} className={l.startsWith("★") ? "text-amber-300" : l.startsWith("~") ? "text-pink-300" : l.startsWith("◐") ? "text-violet-300" : l.startsWith("▶") ? "text-white" : ""}>{l}</li>)}
          </ul>
        </div>
      )}
      {/* phone: compact info */}
      {s && <div className="pointer-events-none absolute bottom-20 left-3 right-3 border border-cyan-400/30 bg-[#0d0a24]/80 p-2 font-mono text-[11px] text-zinc-200 md:hidden">{s.subject.name} · {s.log[s.log.length - 1]}</div>}
      {/* controls */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
        <button onClick={() => setPaused((p) => !p)} className="btn-secondary min-h-11 px-4">{paused ? "▶ Play" : "⏸ Pause"}</button>
        <button onClick={() => ctl.current.next()} className="btn-secondary min-h-11 px-4">⏭ Next subject</button>
        <button onClick={() => setAuto((a) => !a)} className="btn-secondary min-h-11 px-4">{auto ? "🎥 Movie camera" : "🖐 Free camera"}</button>
        <button onClick={fullscreen} className="btn-secondary hidden min-h-11 px-4 sm:block">⛶ Full screen</button>
      </div>
    </div>
  );
}
