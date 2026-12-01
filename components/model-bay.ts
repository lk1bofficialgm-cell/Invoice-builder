// Hikari's Model Bay (v2): a stasis capsule where one of the owner's real Claude Design monsters
// is rebuilt live from the subject strapped into the scanning chair.
//   SCAN    a laser sweeps the subject; a faint blueprint of the whole model appears in the capsule
//   BUILD   every real part of the model flies in from Hikari's console along her beam and locks in
//   SCULPT  a brush moves over the biggest parts and really pushes/pulls their vertices
//   PAINT   real materials are recolored, part by part
//   TEST    the finished model runs its attack animation
//   SAVE    it's saved and the next subject is strapped in
// Everything shown is the real model data: part names, triangle counts, vertices and materials.

import * as THREE from "three";
import * as P from "./lab-props";
import { makeInfoScreen } from "./station-rooms";
import { buildMob, MOBS } from "./cd/mobs";

type Rig = Record<string, THREE.Object3D>;
export type MobInfo = { id: string; name: string; h: number; hp: number; threat: number; faction: string; attack: string; lore: string };
export const BAY_SUBJECTS = ["cultist", "orc", "skeleton", "knight", "ghoul", "goblin"] as const;
const INFO = (id: string) => (MOBS as MobInfo[]).find((m) => m.id === id)!;

const ghostMat = new THREE.LineBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false });
const wireMat = new THREE.LineBasicMaterial({ color: 0x9ff8ff, transparent: true, opacity: 0.95, toneMapped: false });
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
    mats.forEach((mt) => { if (mt !== wireMat && mt !== bandMat && mt !== ghostMat) mt.dispose(); });
  });
}

/** A pool of glowing points (sparks, beam stream, bubbles). */
function pointPool(n: number, color: number, size: number, opacity = 1) {
  const pos = new Float32Array(n * 3).fill(-999);
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pts.frustumCulled = false;
  return { pts, pos, attr: geo.attributes.position as THREE.BufferAttribute };
}

export type BayState = {
  subject: MobInfo; step: string; pct: number; parts: number; total: number; tris: number;
  strokes: number; paints: number; log: string[]; focus: THREE.Vector3; cycle: number;
};
export type ModelBay = {
  group: THREE.Group;
  operator: { x: number; z: number; ry: number };
  update: (t: number, dt: number, hand?: THREE.Vector3) => void;
  state: () => BayState;
  next: () => void;
  dispose: () => void;
};

export function modelBay(): ModelBay {
  const g = new THREE.Group();
  const M = P.LabMat;

  // ---------- platform ----------
  g.add(P.labBox(4.8, 0.14, 3.0, M.dark, 0.9, 0.07, 0.3, 0.05));
  g.add(P.labStrip(4.6, 0.04, 0.03, M.cyan, 0.9, 0.15, 1.8));
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.12, 64), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.6, toneMapped: false }));
  floorRing.rotation.x = -Math.PI / 2; floorRing.position.y = 0.15; g.add(floorRing);
  const floorRing2 = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.27, 6), new THREE.MeshBasicMaterial({ color: 0xb46bff, transparent: true, opacity: 0.6, toneMapped: false }));
  floorRing2.rotation.x = -Math.PI / 2; floorRing2.position.y = 0.151; g.add(floorRing2);

  // ---------- capsule ----------
  const CAP_R = 0.82, CAP_H = 3.0;
  const cap = new THREE.Group(); g.add(cap);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.08, 0.32, 10), M.panel); base.position.y = 0.3; base.castShadow = true; cap.add(base);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 0.86, 0.04, 40), new THREE.MeshStandardMaterial({ color: 0x3ff0ff, emissive: 0x2fd8ff, emissiveIntensity: 0.9, toneMapped: false })); plate.position.y = 0.47; cap.add(plate);
  const glassTube = new THREE.Mesh(new THREE.CylinderGeometry(CAP_R, CAP_R, CAP_H - 0.5, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0x9fdcff, transparent: true, opacity: 0.14, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  glassTube.position.y = 0.45 + (CAP_H - 0.5) / 2; cap.add(glassTube);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; cap.add(P.labBox(0.1, CAP_H - 0.5, 0.1, M.panelLight, Math.sin(a) * (CAP_R + 0.02), 0.45 + (CAP_H - 0.5) / 2, Math.cos(a) * (CAP_R + 0.02), 0.03)); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; cap.add(P.labStrip(0.02, CAP_H - 0.8, 0.02, M.cyan, Math.sin(a) * (CAP_R + 0.08), 0.45 + (CAP_H - 0.5) / 2, Math.cos(a) * (CAP_R + 0.08))); }
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 1.0, 0.34, 10), M.panel); top.position.y = CAP_H + 0.1; cap.add(top);
  const topRing = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.03, 6, 40), M.cyan); topRing.rotation.x = Math.PI / 2; topRing.position.y = CAP_H - 0.08; cap.add(topRing);
  const scan = new THREE.Mesh(new THREE.TorusGeometry(CAP_R - 0.04, 0.03, 6, 48), new THREE.MeshBasicMaterial({ color: 0x9ffaff, toneMapped: false })); scan.rotation.x = Math.PI / 2; cap.add(scan);
  const scanDisc = new THREE.Mesh(new THREE.CircleGeometry(CAP_R - 0.05, 40), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })); scanDisc.rotation.x = -Math.PI / 2; cap.add(scanDisc);
  const glowCol = new THREE.Mesh(new THREE.CylinderGeometry(CAP_R - 0.1, CAP_R - 0.1, CAP_H - 0.6, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x2f8cff, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  glowCol.position.y = glassTube.position.y; cap.add(glowCol);
  const capLight = new THREE.PointLight(0x5fe0ff, 4, 5, 1.6); capLight.position.y = 1.6; cap.add(capLight);
  const bubbles = pointPool(46, 0x9fe8ff, 0.05, 0.7); cap.add(bubbles.pts);
  const bub = Array.from({ length: 46 }, (_, i) => ({ a: (i * 2.4) % 6.28, r: 0.15 + ((i * 37) % 60) / 100, y: ((i * 53) % 280) / 100 + 0.5, v: 0.3 + ((i * 17) % 50) / 100 }));

  // ---------- scanning chair ----------
  const chair = new THREE.Group(); chair.position.set(2.45, 0, 0.35); chair.rotation.y = -0.55; g.add(chair);
  chair.add(P.labBox(0.8, 0.12, 0.7, M.dark, 0, 0.62, 0, 0.04), P.labBox(0.8, 1.3, 0.12, M.panel, 0, 1.25, -0.36, 0.04), P.labBox(0.6, 0.5, 0.5, M.panel, 0, 0.3, 0, 0.04));
  chair.add(P.labStrip(0.04, 1.0, 0.02, M.cyan, 0.3, 1.25, -0.29), P.labStrip(0.04, 1.0, 0.02, M.cyan, -0.3, 1.25, -0.29));
  chair.add(P.labBox(0.1, 0.1, 0.9, M.panelLight, 0, 2.15, 0.05, 0.03));
  const scanHead = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.12, 12), M.violet); scanHead.position.set(0, 2.05, 0.45); chair.add(scanHead);
  const laser = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.0), new THREE.MeshBasicMaterial({ color: 0xc58cff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  laser.rotation.x = -Math.PI / 2; laser.position.set(0, 1, 0.1); chair.add(laser);
  const laserEdge = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.52, 4, 1, Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xe0b8ff, side: THREE.DoubleSide, toneMapped: false }));
  laserEdge.rotation.x = -Math.PI / 2; laser.add(laserEdge); laserEdge.rotation.set(0, 0, 0); laserEdge.scale.set(1.05, 0.95, 1);

  // ---------- console ----------
  const con = new THREE.Group(); con.position.set(1.0, 0, 1.6); con.rotation.y = Math.PI + 0.25; g.add(con);
  con.add(P.labBox(1.3, 0.85, 0.55, M.panel, 0, 0.43, 0, 0.05), P.labStrip(1.0, 0.04, 0.02, M.cyan, 0, 0.6, 0.28));
  const holo = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), new THREE.MeshBasicMaterial({ color: 0x3ff0ff, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  holo.position.set(0, 1.25, -0.1); holo.rotation.x = -0.25; con.add(holo);
  const emitter = new THREE.Object3D(); emitter.position.set(0, 1.25, -0.12); con.add(emitter);
  const operator = { x: 1.0 + Math.sin(0.25) * 0.75, z: 1.6 + 0.75, ry: Math.PI + 0.25 };

  // ---------- screen ----------
  const screen = makeInfoScreen("#3ff0ff", 1.9, 1.05);
  screen.mesh.position.set(0, CAP_H + 1.1, 0.1); g.add(screen.mesh);
  g.add(P.labBox(2.0, 1.15, 0.06, M.trim, 0, CAP_H + 1.1, 0.05, 0.02), P.labBox(0.1, 0.8, 0.1, M.dark, 0, CAP_H + 0.45, 0, 0.02));

  // ---------- beam, stream, sparks, brush ----------
  const beamGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const beam = new THREE.Line(beamGeo, beamMat); beam.frustumCulled = false; g.add(beam);
  const stream = pointPool(40, 0x9ff8ff, 0.07); g.add(stream.pts);
  const sparks = pointPool(220, 0xffe7a0, 0.06); g.add(sparks.pts);
  const sp = Array.from({ length: 220 }, () => ({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }));
  let spI = 0;
  const burst = (wp: THREE.Vector3, n: number) => {
    const l = g.worldToLocal(wp.clone());
    for (let i = 0; i < n; i++) { const s = sp[spI++ % sp.length]; Object.assign(s, { x: l.x, y: l.y, z: l.z, vx: (Math.random() - 0.5) * 2.2, vy: Math.random() * 2.2, vz: (Math.random() - 0.5) * 2.2, life: 0.5 + Math.random() * 0.4 }); }
  };
  const brush = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff7ad9, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
  const brushRing = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffb0ea, toneMapped: false }));
  brush.add(brushRing); brush.visible = false; g.add(brush);

  // ---------- the cycle ----------
  type Piece = { mesh: THREE.Mesh; wire: THREE.LineSegments; y: number; tris: number; p0: THREE.Vector3; s0: THREE.Vector3; at: number; landed: boolean };
  const T_SCAN = 4, T_BUILD = 16, T_SCULPT = 9, T_PAINT = 5, T_TEST = 4, T_SAVE = 2.5;
  const E_SCAN = T_SCAN, E_BUILD = E_SCAN + T_BUILD, E_SCULPT = E_BUILD + T_SCULPT, E_PAINT = E_SCULPT + T_PAINT, E_TEST = E_PAINT + T_TEST, CYCLE = E_TEST + T_SAVE;
  let idx = 0, t0 = -1, cycle = 0;
  let built: THREE.Group | null = null, seated: THREE.Group | null = null, bands: THREE.Object3D[] = [];
  let pieces: Piece[] = [], tris = 0, parts = 0, strokes = 0, paints = 0, step = "", pct = 0;
  const log: string[] = [];
  const say = (s: string) => { log.push(s); if (log.length > 40) log.shift(); };
  const focus = new THREE.Vector3();
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), hl = new THREE.Vector3(), target = new THREE.Vector3();
  // sculpt / paint state
  let sculptPiece: Piece | null = null, sculptCenter = new THREE.Vector3(), sculptSign = 1, sculptT = 0, sculptSize = 0.1;
  let paintList: { m: THREE.MeshStandardMaterial; from: THREE.Color; to: THREE.Color; t0: number }[] = [];
  let laserMin = 0.7, laserMax = 1.9;

  function seatSubject(id: string) {
    const s = subject(id, 1.75);
    const rig = s.userData.rig as Rig;
    for (const sd of ["L", "R"]) {
      if (rig["leg" + sd]) rig["leg" + sd].rotation.x = -1.45;
      if (rig["knee" + sd]) rig["knee" + sd].rotation.x = 1.45;
      if (rig["arm" + sd]) { rig["arm" + sd].rotation.x = 0.55; rig["arm" + sd].rotation.z = (sd === "L" ? -1 : 1) * 0.18; }
      if (rig["fore" + sd]) rig["fore" + sd].rotation.x = -0.9;
    }
    if (rig.head) rig.head.rotation.x = 0.25;
    chair.add(s); s.updateMatrixWorld(true);
    const hips = rig.hips ?? rig.torso;
    if (hips) { hips.getWorldPosition(tmp); chair.worldToLocal(tmp); s.position.y += 0.7 - tmp.y; s.position.z += -0.05 - tmp.z; }
    s.updateMatrixWorld(true);
    const ring = (o: THREE.Object3D | undefined, r: number, rotX = Math.PI / 2) => {
      if (!o) return;
      o.getWorldPosition(tmp); chair.worldToLocal(tmp);
      const b = new THREE.Mesh(new THREE.TorusGeometry(r, 0.022, 6, 24), bandMat); b.position.copy(tmp); b.rotation.x = rotX; chair.add(b); bands.push(b);
    };
    ring(rig.torso, 0.3); ring(rig.handL, 0.07, 0); ring(rig.handR, 0.07, 0);
    for (const sd of ["L", "R"]) { const k = rig["knee" + sd]; if (k) ring(k.children[0] ?? k, 0.08); }
    const bb = new THREE.Box3().setFromObject(s); laserMin = chair.worldToLocal(bb.min.clone()).y + 0.05; laserMax = chair.worldToLocal(bb.max.clone()).y;
    return s;
  }

  function startCycle(t: number) {
    t0 = t; cycle++;
    if (built) { cap.remove(built); disposeTree(built); }
    if (seated) { chair.remove(seated); disposeTree(seated); }
    bands.forEach((b) => b.removeFromParent()); bands = [];
    const id = BAY_SUBJECTS[idx % BAY_SUBJECTS.length];
    seated = seatSubject(id);
    built = subject(id, 1.9);
    built.position.y = 0.49; built.rotation.y = 0.35;
    cap.add(built); built.updateMatrixWorld(true);
    pieces = []; tris = 0; parts = 0; strokes = 0; paints = 0; paintList = []; sculptPiece = null;
    built.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.getWorldPosition(tmp);
      const wire = new THREE.LineSegments(new THREE.WireframeGeometry(m.geometry), ghostMat);
      m.add(wire); // rides along with the part
      const tr = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
      pieces.push({ mesh: m, wire, y: tmp.y, tris: tr, p0: m.position.clone(), s0: m.scale.clone(), at: 0, landed: false });
      tris += tr;
    });
    pieces.sort((a, b) => a.y - b.y);
    pieces.forEach((p, i) => { p.at = E_SCAN + (i / pieces.length) * (T_BUILD - 1.2); (p.mesh.material as THREE.Material).visible = true; p.mesh.visible = true; setSolid(p, false); });
    log.length = 0;
    say(`▶ New subject: ${INFO(id).name}`);
    say(`  scanning ${pieces.length} parts · ${Math.round(tris).toLocaleString()} triangles`);
  }
  // a part shows either its solid surface or only its wireframe (the wire is a child, so hide the surface via a flag)
  function setSolid(p: Piece, solid: boolean) {
    p.mesh.userData.hiddenSurface = !solid;
    p.mesh.material = solid ? (p.mesh.userData.mat ?? p.mesh.material) : (p.mesh.userData.mat ??= p.mesh.material, INVISIBLE);
  }

  function update(t: number, dt: number, hand?: THREE.Vector3) {
    if (t0 < 0 || t - t0 > CYCLE) { if (t0 >= 0) idx++; startCycle(t); }
    const k = t - t0;
    const id = BAY_SUBJECTS[idx % BAY_SUBJECTS.length];
    const rig = (built?.userData.rig ?? {}) as Rig;
    const upd = built?.userData.update as ((mode: string, t: number) => void) | undefined;
    let scanY = 0.5, beamOn = false;
    emitter.getWorldPosition(hl);
    const from = hand ? hand.clone() : hl.clone();

    // the model's own animation first (it resets joints), then the build effects on top
    if (k < E_TEST && k >= E_PAINT) upd?.("attack", ((k - E_PAINT) / T_TEST) * 2.3);
    else upd?.("idle", k < E_BUILD ? 0 : t);
    if (built) built.rotation.y = 0.35 + (k > E_BUILD && k < E_PAINT ? (k - E_BUILD) * 0.35 : k >= E_PAINT ? (E_PAINT - E_BUILD) * 0.35 : 0);

    if (k < E_SCAN) {
      step = "Scanning the subject";
      pct = Math.round((k / E_SCAN) * 5);
      ghostMat.opacity = 0.12 * (k / E_SCAN);
      seated?.getWorldPosition(focus); focus.y += 1;
    } else if (k < E_BUILD) {
      step = "Building the mesh";
      ghostMat.opacity = 0.12;
      for (const p of pieces) {
        const u = (k - p.at) / 0.6;
        if (u < 0) { p.mesh.visible = true; p.wire.material = ghostMat; setSolid(p, false); continue; }
        if (u < 1) {
          // flying in from the console along the beam
          beamOn = true;
          p.wire.material = wireMat; setSolid(p, false);
          const parent = p.mesh.parent!;
          tmp.copy(p.p0); parent.localToWorld(tmp); // final world position
          const e = u * u * (3 - 2 * u);
          tmp2.copy(hl).lerp(tmp, e); tmp2.y += Math.sin(e * Math.PI) * 0.35;
          parent.worldToLocal(tmp2); p.mesh.position.copy(tmp2);
          p.mesh.scale.copy(p.s0).multiplyScalar(0.25 + 0.75 * e);
          target.copy(tmp); focus.lerp(tmp, 0.2);
          scanY = cap.worldToLocal(tmp.clone()).y;
        } else if (!p.landed) {
          p.landed = true; parts++;
          p.mesh.position.copy(p.p0); p.mesh.scale.copy(p.s0);
          setSolid(p, true); p.wire.visible = false;
          p.mesh.getWorldPosition(tmp); burst(tmp, 10);
          say(`+ ${p.mesh.name || "part"} · ${Math.round(p.tris)} tris`);
        }
      }
      pct = 5 + Math.round((parts / Math.max(1, pieces.length)) * 65);
    } else if (k < E_SCULPT) {
      step = "Sculpting the shape";
      ghostMat.opacity = Math.max(0, ghostMat.opacity - dt * 0.2);
      for (const p of pieces) if (!p.landed) { p.landed = true; parts++; p.mesh.position.copy(p.p0); p.mesh.scale.copy(p.s0); setSolid(p, true); p.wire.visible = false; }
      // pick a big part and stroke over it, really moving its vertices
      if (!sculptPiece || sculptT > 2.2) {
        const big = [...pieces].sort((a, b) => b.tris - a.tris).slice(0, 6);
        sculptPiece = big[Math.floor(Math.random() * big.length)];
        const pa = sculptPiece.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const vi = Math.floor(Math.random() * pa.count);
        sculptCenter.fromBufferAttribute(pa, vi);
        sculptPiece.mesh.geometry.computeBoundingSphere();
        sculptSize = Math.max(0.02, sculptPiece.mesh.geometry.boundingSphere!.radius);
        sculptSign = Math.random() < 0.6 ? 1 : -1; sculptT = 0; strokes++;
        say(`~ sculpt ${sculptPiece.mesh.name || "part"} (${sculptSign > 0 ? "build up" : "carve"})`);
      }
      sculptT += dt;
      const geo = sculptPiece.mesh.geometry, pa = geo.attributes.position as THREE.BufferAttribute, na = geo.attributes.normal as THREE.BufferAttribute | undefined;
      // brush drifts across the surface
      const wob = tmp2.set(Math.sin(t * 3.1), Math.cos(t * 2.3), Math.sin(t * 1.7)).multiplyScalar(sculptSize * 0.35 * dt);
      sculptCenter.add(wob);
      const R = sculptSize * 0.55, amt = sculptSign * sculptSize * 0.12 * dt;
      for (let i = 0; i < pa.count; i++) {
        tmp.fromBufferAttribute(pa, i);
        const d = tmp.distanceTo(sculptCenter);
        if (d > R) continue;
        const w = (1 - d / R) ** 2;
        if (na) { tmp2.fromBufferAttribute(na, i); tmp.addScaledVector(tmp2, amt * w); }
        else tmp.addScaledVector(tmp.clone().normalize(), amt * w);
        pa.setXYZ(i, tmp.x, tmp.y, tmp.z);
      }
      pa.needsUpdate = true;
      tmp.copy(sculptCenter); sculptPiece.mesh.localToWorld(tmp);
      target.copy(tmp); focus.lerp(tmp, 0.1); beamOn = true;
      brush.visible = true; brush.position.copy(g.worldToLocal(tmp.clone()));
      const ws = new THREE.Vector3(); sculptPiece.mesh.getWorldScale(ws);
      brush.scale.setScalar(Math.max(0.05, R * ws.x)); brushRing.rotation.x = t * 3;
      if (Math.random() < 0.3) burst(tmp, 1);
      scanY = cap.worldToLocal(tmp.clone()).y;
      pct = 70 + Math.round(((k - E_BUILD) / T_SCULPT) * 15);
    } else if (k < E_PAINT) {
      step = "Painting colors";
      brush.visible = false;
      if (!paintList.length && built) {
        const mats = new Set<THREE.MeshStandardMaterial>();
        pieces.forEach((p) => { const m = p.mesh.userData.mat ?? p.mesh.material; if ((m as THREE.MeshStandardMaterial).color && !(m as THREE.MeshStandardMaterial).emissiveIntensity) mats.add(m as THREE.MeshStandardMaterial); });
        [...mats].sort(() => Math.random() - 0.5).slice(0, 4).forEach((m, i) => {
          const to = m.color.clone().offsetHSL((Math.random() - 0.5) * 0.12, 0.08, (Math.random() - 0.5) * 0.08);
          paintList.push({ m, from: m.color.clone(), to, t0: E_SCULPT + i * 1.1 });
        });
      }
      for (const pl of paintList) {
        const u = Math.min(1, Math.max(0, (k - pl.t0) / 1.0));
        if (u > 0 && !pl.m.userData.painted) { pl.m.userData.painted = true; paints++; say(`◐ paint ${pl.m.name || "material"} → #${pl.to.getHexString()}`); }
        pl.m.color.copy(pl.from).lerp(pl.to, u);
        if (u > 0 && u < 1) { const p = pieces.find((x) => (x.mesh.userData.mat ?? x.mesh.material) === pl.m); if (p) { p.mesh.getWorldPosition(target); beamOn = true; focus.lerp(target, 0.1); } }
      }
      pct = 85 + Math.round(((k - E_SCULPT) / T_PAINT) * 8);
    } else if (k < E_TEST) {
      if (step !== "Testing the animation") say("⚔ testing the attack animation");
      step = "Testing the animation";
      scanY = 0.5 + ((k - E_PAINT) / T_TEST) * (CAP_H - 0.6);
      if (rig.torso) rig.torso.getWorldPosition(focus);
      pct = 95;
    } else {
      if (step !== "Saved") { say(`★ saved ${INFO(id).name.toLowerCase().replace(/ /g, "_")}.glb · ${parts} parts · ${strokes} sculpt strokes · ${paints} paints`); built?.getWorldPosition(tmp); if (built) { tmp.y += 1; burst(tmp, 40); } }
      step = "Saved";
      const f = 1 - (k - E_TEST) / T_SAVE;
      if (built) built.scale.setScalar(Math.max(0.001, f) * (built.userData.s0 ??= built.scale.x));
      scanY = 0.5 + f * (CAP_H - 0.6);
      pct = 100;
    }

    // capsule FX
    scan.position.y = scanDisc.position.y = THREE.MathUtils.clamp(scanY, 0.5, CAP_H - 0.2);
    capLight.intensity = 3 + Math.sin(t * 6) * 0.8;
    floorRing.rotation.z = t * 0.4; floorRing2.rotation.z = -t * 0.25;
    bub.forEach((b, i) => { b.y += b.v * dt; if (b.y > CAP_H - 0.3) b.y = 0.55; bubbles.pos[i * 3] = Math.cos(b.a + t * 0.3) * b.r; bubbles.pos[i * 3 + 1] = b.y; bubbles.pos[i * 3 + 2] = Math.sin(b.a + t * 0.3) * b.r; });
    bubbles.attr.needsUpdate = true;
    // chair laser sweeps the subject during scan and build
    laser.visible = k < E_BUILD;
    laser.position.y = laserMin + (0.5 + 0.5 * Math.sin(t * 2.2)) * (laserMax - laserMin);
    (laser.material as THREE.MeshBasicMaterial).opacity = 0.16 + Math.abs(Math.sin(t * 9)) * 0.1;
    scanHead.rotation.y = t * 2;

    // beam + particle stream from Hikari's hand to the work
    if (beamOn) {
      const a = g.worldToLocal(from.clone()), b = g.worldToLocal(target.clone());
      const pos = beamGeo.attributes.position as THREE.BufferAttribute;
      pos.setXYZ(0, a.x, a.y, a.z); pos.setXYZ(1, b.x, b.y, b.z); pos.needsUpdate = true;
      beam.visible = true; beamMat.opacity = 0.5 + Math.sin(t * 25) * 0.4;
      for (let i = 0; i < 40; i++) { const u = (i / 40 + t * 1.6) % 1; stream.pos[i * 3] = a.x + (b.x - a.x) * u; stream.pos[i * 3 + 1] = a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * 0.05; stream.pos[i * 3 + 2] = a.z + (b.z - a.z) * u; }
    } else { beam.visible = false; stream.pos.fill(-999); }
    stream.attr.needsUpdate = true;
    sp.forEach((s, i) => {
      if (s.life > 0) { s.life -= dt; s.vy -= 4 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
      sparks.pos[i * 3] = s.x; sparks.pos[i * 3 + 1] = s.life > 0 ? s.y : -999; sparks.pos[i * 3 + 2] = s.z;
    });
    sparks.attr.needsUpdate = true;

    if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) screen.draw(`Model Bay · Hikari`, [`Subject: ${INFO(id).name}`, `Step: ${step}`, `Parts: ${parts} / ${pieces.length}`, `Triangles: ${Math.round(tris).toLocaleString()}`], `${pct}%`);
  }

  return {
    group: g, operator, update,
    state: () => ({ subject: INFO(BAY_SUBJECTS[idx % BAY_SUBJECTS.length]), step, pct, parts, total: pieces.length, tris: Math.round(tris), strokes, paints, log: [...log], focus: focus.clone(), cycle }),
    next: () => { idx++; t0 = -1; },
    dispose: () => { if (built) disposeTree(built); if (seated) disposeTree(seated); },
  };
}

// an invisible material: the part's wire child still draws while its surface is hidden
const INVISIBLE = new THREE.MeshBasicMaterial({ visible: false });
