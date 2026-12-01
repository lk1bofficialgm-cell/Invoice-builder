// The lab's 3D art: crew figurines, the command table and the desk.
// Files live in /public/models/lab. Every load fails soft: a missing or broken
// file gives null and the scene keeps what it already has.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Crew members that have a figurine. Anyone else keeps the built-in character. */
export const CREW_MODELS = new Set(["tetsu", "ren", "hikari", "kiyomi", "ryuuji", "yume", "daichi", "sora", "hayate", "kanon"]);
export const crewModel = (name: string) => {
  const key = name.trim().toLowerCase();
  return CREW_MODELS.has(key) ? key : null;
};

export type LabModel = {
  /** The model, 1 unit tall, standing on y = 0 and centred on x/z. Scale it to the size you want. */
  group: THREE.Group;
  /** Width and depth when it is 1 unit tall. */
  width: number;
  depth: number;
};

/**
 * glow: how much of its own colour a model gives off (so it reads in a dark room).
 * tint: darkens or brightens its colours. shine: how strongly it mirrors the room's lights.
 */
export type ModelLook = { glow?: number; tint?: number; shine?: number };

type Template = { scene: THREE.Object3D; size: THREE.Vector3; min: THREE.Vector3; center: THREE.Vector3 };

export type ModelKit = {
  /**
   * A fresh copy of a model (copies share geometry and textures), or null if the file isn't there.
   * `look` sets how the model is lit the first time it is loaded.
   */
  load: (file: string, look?: ModelLook) => Promise<LabModel | null>;
  dispose: () => void;
};

/** @param lite phones: colour texture only (no normal or roughness maps), to save memory */
export function makeModelKit({ lite, anisotropy }: { lite: boolean; anisotropy: number }): ModelKit {
  const loader = new GLTFLoader();
  const cache = new Map<string, Promise<Template | null>>();
  let dead = false;

  const freeTemplate = (t: Template) => {
    t.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose();
        mat.dispose();
      }
    });
  };

  function template(file: string, { glow = 0, tint = 1, shine = 1 }: ModelLook) {
    let p = cache.get(file);
    if (!p) {
      p = loader.loadAsync(`/models/lab/${file}.glb`).then(
        (gltf) => {
          const scene = gltf.scene;
          scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            m.castShadow = true;
            m.receiveShadow = false;
            const mat = m.material as THREE.MeshStandardMaterial;
            if (!mat?.isMeshStandardMaterial) return;
            if (mat.map) mat.map.anisotropy = anisotropy;
            if (lite) {
              mat.normalMap?.dispose(); mat.normalMap = null;
              mat.roughnessMap?.dispose(); mat.roughnessMap = null;
              mat.metalnessMap?.dispose(); mat.metalnessMap = null;
              mat.roughness = 0.42; mat.metalness = 0.05;
            }
            mat.color.multiplyScalar(tint);
            mat.envMapIntensity = shine;
            if (glow > 0 && mat.map) { mat.emissive.set(0xffffff); mat.emissiveMap = mat.map; mat.emissiveIntensity = glow; }
          });
          scene.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(scene);
          const t: Template = { scene, size: box.getSize(new THREE.Vector3()), min: box.min.clone(), center: box.getCenter(new THREE.Vector3()) };
          if (dead || !(t.size.y > 0)) { freeTemplate(t); return null; }
          return t;
        },
        () => null,
      );
      cache.set(file, p);
    }
    return p;
  }

  return {
    async load(file, look = {}) {
      const t = await template(file, look);
      if (!t || dead) return null;
      const k = 1 / t.size.y;
      const inner = t.scene.clone(true);
      inner.scale.multiplyScalar(k);
      inner.position.set(-t.center.x * k, -t.min.y * k, -t.center.z * k);
      const group = new THREE.Group();
      group.add(inner);
      return { group, width: t.size.x * k, depth: t.size.z * k };
    },
    dispose() {
      dead = true;
      for (const p of cache.values()) p.then((t) => t && freeTemplate(t));
      cache.clear();
    },
  };
}
