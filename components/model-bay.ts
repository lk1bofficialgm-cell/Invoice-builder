// Hikari's Model Bay: a stasis capsule where a 3D model is built live, piece by piece,
// from a subject strapped into the scanning chair next to it.
// The models are the owner's real Claude Design monsters: every part you see appear is a real
// mesh of that model, revealed in build order (wireframe first, then solid), then sculpted.

import * as THREE from "three";
import * as P from "./lab-props";
import { makeInfoScreen } from "./station-rooms";
import { buildMob, MOBS } from "./cd/mobs";

type Rig = Record<string, THREE.Object3D>;
const SUBJECTS = ["cultist", "orc", "skeleton", "knight", "ghoul", "goblin"] as const;
const NAME = (id: string) => (MOBS as { id: string; name: string }[]).find((m) => m.id === id)?.name ?? id;

const wireMat = new THREE.LineBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.85, toneMapped: false });
const bandMat = new THREE.MeshStandardMaterial({ color: 0x3ff0ff, emissive: 0x3ff0ff, emissiveIntensity: 2.4, toneMapped: false });
const beamMat = new THREE.LineBasicMaterial({ color: 0x9be8ff, transparent: true, opacity: 0.9, toneMapped: false });

function subject(id: string, h: number) {
  const g = buildMob(THREE, id) as THREE.Group;
  const box = new THREE.Box3().setFromObject(g);
  g.scale.multiplyScalar(h / Math.max(0.5, box.max.y - box.min.y));
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
function disposeTree(o: THREE.Object3D) {
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    mats.forEach((mt) => { if (mt !== wireMat && mt !== bandMat) mt.dispose(); });
  });
}

export type ModelBay = {
  group: THREE.Group;
  /** where Hikari stands to work (local to the bay), facing the capsule */
  operator: { x: number; z: number; ry: number };
  update: (t: number, dt: number, hand?: THREE.Vector3) => void;
  dispose: () => void;
};

export function modelBay(): ModelBay {
  const g = new THREE.Group();
  const M = P.LabMat;

  // ---------- platform, capsule, chair, console ----------
  g.add(P.labBox(4.6, 0.14, 2.8, M.dark, 0.9, 0.07, 0.3, 0.05));
  g.add(P.labStrip(4.4, 0.04, 0.03, M.cyan, 0.9, 0.15, 1.7));
  // capsule
  const CAP_R = 0.78, CAP_H = 2.9;
  const cap = new THREE.Group(); g.add(cap);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.02, 0.3, 10), M.panel); base.position.y = 0.29; base.castShadow = true; cap.add(base);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 0.04, 32), new THREE.MeshStandardMaterial({ color: 0x3ff0ff, emissive: 0x2fd8ff, emissiveIntensity: 0.8, toneMapped: false })); plate.position.y = 0.46; cap.add(plate);
  const glassTube = new THREE.Mesh(new THREE.CylinderGeometry(CAP_R, CAP_R, CAP_H - 0.5, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.16, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  glassTube.position.y = 0.44 + (CAP_H - 0.5) / 2; cap.add(glassTube);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; const rib = P.labBox(0.1, CAP_H - 0.5, 0.1, M.panelLight, Math.sin(a) * (CAP_R + 0.02), 0.44 + (CAP_H - 0.5) / 2, Math.cos(a) * (CAP_R + 0.02), 0.03); cap.add(rib); }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 0.95, 0.32, 10), M.panel); top.position.y = CAP_H + 0.1; cap.add(top);
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.03, 6, 40), M.cyan); topRing.rotation.x = Math.PI / 2; topRing.position.y = CAP_H - 0.08; cap.add(topRing);
  const scan = new THREE.Mesh(new THREE.TorusGeometry(CAP_R - 0.04, 0.025, 6, 48), new THREE.MeshBasicMaterial({ color: 0x7ff6ff, toneMapped: false })); scan.rotation.x = Math.PI / 2; cap.add(scan);
  const scanDisc = new THREE.Mesh(new THREE.CircleGeometry(CAP_R - 0.05, 40), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })); scanDisc.rotation.x = -Math.PI / 2; cap.add(scanDisc);
  const glowCol = new THREE.Mesh(new THREE.CylinderGeometry(CAP_R - 0.1, CAP_R - 0.1, CAP_H - 0.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x2f8cff, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  glowCol.position.y = glassTube.position.y; cap.add(glowCol);
  const capLight = new THREE.PointLight(0x5fe0ff, 4, 5, 1.6); capLight.position.y = 1.6; cap.add(capLight);

  // scanning chair (subject strapped in)
  const chair = new THREE.Group(); chair.position.set(2.35, 0, 0.35); chair.rotation.y = -0.55; g.add(chair);
  const seat = P.labBox(0.8, 0.12, 0.7, M.dark, 0, 0.62, 0, 0.04); chair.add(seat);
  chair.add(P.labBox(0.8, 1.3, 0.12, M.panel, 0, 1.25, -0.36, 0.04), P.labBox(0.6, 0.5, 0.5, M.panel, 0, 0.3, 0, 0.04));
  chair.add(P.labStrip(0.04, 1.0, 0.02, M.cyan, 0.3, 1.25, -0.29), P.labStrip(0.04, 1.0, 0.02, M.cyan, -0.3, 1.25, -0.29));
  const scanArm = P.labBox(0.1, 0.1, 0.9, M.panelLight, 0, 2.05, 0.05, 0.03); chair.add(scanArm);
  const scanHead = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.12, 12), M.violet); scanHead.position.set(0, 1.95, 0.45); chair.add(scanHead);
  const scanCone = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.2, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0xb46bff, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  scanCone.position.set(0, 1.35, 0.4); chair.add(scanCone);

  // operator console (Hikari works here)
  const con = new THREE.Group(); con.position.set(1.0, 0, 1.55); con.rotation.y = Math.PI + 0.25; g.add(con);
  con.add(P.labBox(1.3, 0.85, 0.55, M.panel, 0, 0.43, 0, 0.05), P.labStrip(1.0, 0.04, 0.02, M.cyan, 0, 0.6, 0.28));
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  holo.position.set(0, 1.25, -0.1); holo.rotation.x = -0.25; con.add(holo);
  const operator = { x: 1.0 + Math.sin(0.25) * 0.75, z: 1.55 + 0.75, ry: Math.PI + 0.25 };

  // progress screen above the capsule
  const screen = makeInfoScreen("#3ff0ff", 1.9, 1.05);
  screen.mesh.position.set(0, CAP_H + 1.05, 0.1); g.add(screen.mesh);
  g.add(P.labBox(2.0, 1.15, 0.06, M.trim, 0, CAP_H + 1.05, 0.05, 0.02));
  g.add(P.labBox(0.1, 0.8, 0.1, M.dark, 0, CAP_H + 0.4, 0, 0.02));

  // beam from Hikari's hands to the part being worked on
  const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const beam = new THREE.Line(beamGeo, beamMat); beam.frustumCulled = false; g.add(beam);
  const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xcffbff, toneMapped: false })); g.add(spark);

  // ---------- the build cycle ----------
  type Piece = { mesh: THREE.Mesh; wire: THREE.LineSegments; y: number; mat: THREE.Material };
  let idx = 0, t0 = -1;
  let built: THREE.Group | null = null, pieces: Piece[] = [], tris = 0;
  let seated: THREE.Group | null = null, bands: THREE.Object3D[] = [];
  let lastMod = 0, modPiece: Piece | null = null, modT = 0, step = "";
  const BUILD = 16, SCULPT = 9, TEST = 3.5, SWAP = 2.5, CYCLE = BUILD + SCULPT + TEST + SWAP;
  const tmp = new THREE.Vector3(), handLocal = new THREE.Vector3(), target = new THREE.Vector3();

  function seat_(id: string) {
    const s = subject(id, 1.75);
    const rig = s.userData.rig as Rig;
    // sit: thighs forward, shins down, arms behind the back
    for (const sd of ["L", "R"]) {
      if (rig["leg" + sd]) rig["leg" + sd].rotation.x = -1.45;
      if (rig["knee" + sd]) rig["knee" + sd].rotation.x = 1.45;
      if (rig["arm" + sd]) { rig["arm" + sd].rotation.x = 0.55; rig["arm" + sd].rotation.z = (sd === "L" ? -1 : 1) * 0.18; }
      if (rig["fore" + sd]) rig["fore" + sd].rotation.x = -0.9;
    }
    if (rig.head) rig.head.rotation.x = 0.25; // head down, waiting
    chair.add(s);
    s.updateMatrixWorld(true);
    // put the hips on the seat
    const hips = rig.hips ?? rig.torso;
    if (hips) { hips.getWorldPosition(tmp); chair.worldToLocal(tmp); s.position.y += 0.7 - tmp.y; s.position.z += -0.05 - tmp.z; }
    s.updateMatrixWorld(true);
    // glowing restraints: chest, wrists and ankles
    const ring = (o: THREE.Object3D | undefined, r: number, rotX = Math.PI / 2) => {
      if (!o) return;
      o.getWorldPosition(tmp); chair.worldToLocal(tmp);
      const b = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 6, 24), bandMat); b.position.copy(tmp); b.rotation.x = rotX; chair.add(b); bands.push(b);
    };
    ring(rig.torso, 0.3); ring(rig.handL, 0.07, 0); ring(rig.handR, 0.07, 0);
    for (const sd of ["L", "R"]) { const k = rig["knee" + sd]; if (k) { const sh = k.children[0]; ring(sh ?? k, 0.08); } }
    return s;
  }

  function startCycle(t: number) {
    t0 = t;
    if (built) { cap.remove(built); disposeTree(built); }
    if (seated) { chair.remove(seated); disposeTree(seated); }
    bands.forEach((b) => b.removeFromParent()); bands = [];
    const id = SUBJECTS[idx % SUBJECTS.length];
    seated = seat_(id);
    built = subject(id, 1.85);
    built.position.y = 0.48;
    built.rotation.y = 0.35;
    cap.add(built);
    built.updateMatrixWorld(true);
    pieces = []; tris = 0;
    built.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.getWorldPosition(tmp);
      const wire = new THREE.LineSegments(new THREE.WireframeGeometry(m.geometry), wireMat);
      wire.position.copy(m.position); wire.quaternion.copy(m.quaternion); wire.scale.copy(m.scale);
      m.parent!.add(wire);
      wire.visible = false; m.visible = false;
      pieces.push({ mesh: m, wire, y: tmp.y, mat: m.material as THREE.Material });
      tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    });
    pieces.sort((a, b) => a.y - b.y);
    lastMod = 0; modPiece = null;
  }

  function update(t: number, dt: number, hand?: THREE.Vector3) {
    if (t0 < 0 || t - t0 > CYCLE) { if (t0 >= 0) idx++; startCycle(t); }
    const k = t - t0;
    const id = SUBJECTS[idx % SUBJECTS.length];
    let done = pieces.length, focus: THREE.Object3D | null = null, scanY = 0.5;
    const rig = (built?.userData.rig ?? {}) as Rig;
    const upd = built?.userData.update as ((mode: string, t: number) => void) | undefined;

    if (k < BUILD) upd?.("idle", 0); else if (k < BUILD + SCULPT) upd?.("idle", t);
    if (k < BUILD) {
      // 1) BUILD: parts appear bottom to top: wireframe first, then solid
      step = k < 2 ? "Scanning subject" : "Building the mesh";
      const n = Math.max(0, (k - 2) / (BUILD - 2)) * pieces.length;
      done = Math.floor(n);
      pieces.forEach((p, i) => {
        const wireOnly = i < n && i >= n - Math.max(3, pieces.length * 0.12);
        p.wire.visible = i < n && wireOnly;
        p.mesh.visible = i < n && !wireOnly;
      });
      const cur = pieces[Math.min(pieces.length - 1, Math.max(0, done))];
      if (cur) { focus = cur.mesh; cur.mesh.getWorldPosition(target); scanY = cap.worldToLocal(target.clone()).y; }
    } else if (k < BUILD + SCULPT) {
      // 2) SCULPT: Hikari tweaks parts: resize, recolor, smooth (all on the real model)
      step = ["Sculpting the shape", "Painting colors", "Adding wear and dirt"][Math.floor(((k - BUILD) / SCULPT) * 3) % 3];
      pieces.forEach((p) => { p.mesh.visible = true; p.wire.visible = false; });
      if (k - lastMod > 0.9 && pieces.length) {
        lastMod = k; modT = 0;
        modPiece = pieces[Math.floor(Math.random() * pieces.length)];
        const m = modPiece.mesh.material as THREE.MeshStandardMaterial;
        if (m.color && step === "Painting colors") m.color.offsetHSL((Math.random() - 0.5) * 0.06, 0, (Math.random() - 0.5) * 0.08);
      }
      if (modPiece) {
        modT += dt;
        const pulse = 1 + Math.sin(Math.min(1, modT / 0.6) * Math.PI) * 0.18;
        modPiece.mesh.scale.setScalar(pulse * (modPiece.mesh.userData.s0 ??= modPiece.mesh.scale.x));
        modPiece.wire.visible = modT < 0.6;
        focus = modPiece.mesh; modPiece.mesh.getWorldPosition(target); scanY = cap.worldToLocal(target.clone()).y;
      }
    } else if (k < BUILD + SCULPT + TEST) {
      // 3) TEST: the finished model tries its attack
      step = "Testing the animation";
      if (modPiece) { modPiece.mesh.scale.setScalar(modPiece.mesh.userData.s0 ?? 1); modPiece = null; }
      upd?.("attack", ((k - BUILD - SCULPT) / TEST) * 2.3);
      scanY = 0.5 + ((k - BUILD - SCULPT) / TEST) * (CAP_H - 0.6);
      if (rig.torso) { rig.torso.getWorldPosition(target); focus = rig.torso; }
    } else {
      // 4) SWAP: save and bring in the next subject
      step = "Saved. Next subject…";
      const f = 1 - (k - BUILD - SCULPT - TEST) / SWAP;
      if (built) built.scale.setScalar(Math.max(0.001, f) * (built.userData.s0 ??= built.scale.x));
      scanY = 0.5 + f * (CAP_H - 0.6);
      focus = null;
    }

    // scanner ring and glow follow the work
    scan.position.y = scanDisc.position.y = THREE.MathUtils.clamp(scanY, 0.5, CAP_H - 0.2);
    capLight.intensity = 3 + Math.sin(t * 6) * 0.8;
    scanCone.material.opacity = 0.08 + Math.abs(Math.sin(t * 3)) * 0.1;
    scanHead.rotation.y = t * 2;

    // beam from Hikari's hands (or the console) to the part being made
    if (focus) {
      if (hand) handLocal.copy(hand); else { con.localToWorld(handLocal.set(0, 1.2, -0.1)); }
      g.worldToLocal(handLocal);
      const loc = g.worldToLocal(target.clone());
      const jit = 0.02 * Math.sin(t * 40);
      const pos = beamGeo.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, handLocal.x, handLocal.y, handLocal.z); pos.setXYZ(1, loc.x + jit, loc.y, loc.z - jit); pos.needsUpdate = true;
      beam.visible = spark.visible = true;
      spark.position.copy(loc); spark.scale.setScalar(0.8 + Math.sin(t * 30) * 0.4);
      beamMat.opacity = 0.55 + Math.sin(t * 25) * 0.35;
    } else beam.visible = spark.visible = false;

    // live screen
    if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) {
      const pct = Math.round(k < BUILD ? (done / Math.max(1, pieces.length)) * 80 : k < BUILD + SCULPT ? 80 + ((k - BUILD) / SCULPT) * 15 : k < BUILD + SCULPT + TEST ? 97 : 100);
      screen.draw(`Model Bay · Hikari`, [`Subject: ${NAME(id)}`, `Step: ${step}`, `Parts: ${Math.min(done, pieces.length)} / ${pieces.length}`, `Triangles: ${Math.round(tris).toLocaleString()}`], `${pct}%`);
    }
  }

  return {
    group: g, operator, update,
    dispose: () => { if (built) disposeTree(built); if (seated) disposeTree(seated); },
  };
}
