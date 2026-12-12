import { Group, Material, Mesh } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ModelKey =
  | 'vortex'
  | 'operator'
  | 'pulse12'
  | 'striker'
  | 'heavy'
  | 'drone'
  | 'boss';

const MODEL_VER = 'v30';
const MODEL_PATHS: Record<ModelKey, string> = {
  vortex: `./models/vortex9.glb?${MODEL_VER}`,
  operator: `./models/operator.glb?${MODEL_VER}`,
  pulse12: `./models/pulse12.glb?${MODEL_VER}`,
  striker: `./models/striker.glb?${MODEL_VER}`,
  heavy: `./models/heavy.glb?${MODEL_VER}`,
  drone: `./models/drone.glb?${MODEL_VER}`,
  boss: `./models/boss.glb?${MODEL_VER}`,
};

const cache = new Map<ModelKey, Group>();
let preloadPromise: Promise<void> | null = null;
const readyListeners: Array<() => void> = [];

/**
 * Preloads all 7 Blender 5.3 hard-surface PBR .glb models in parallel.
 * Safe to call multiple times; gracefully falls back to procedural geometry if offline & uncached.
 */
export function preloadAllModels(): Promise<void> {
  if (preloadPromise) return preloadPromise;
  const loader = new GLTFLoader();
  const entries = Object.entries(MODEL_PATHS) as Array<[ModelKey, string]>;

  preloadPromise = Promise.all(
    entries.map(async ([key, url]) => {
      try {
        const gltf = await loader.loadAsync(url);
        cache.set(key, gltf.scene);
      } catch {
        // Fallback procedural mesh stays active if GLB cannot be fetched
      }
    })
  ).then(() => {
    for (const cb of readyListeners) cb();
    readyListeners.length = 0;
  });

  return preloadPromise;
}

export function onModelsReady(cb: () => void): void {
  if (cache.size === Object.keys(MODEL_PATHS).length) {
    cb();
    return;
  }
  readyListeners.push(cb);
}

/**
 * Clones a cached Blender GLB scene with independent materials so per-bot hit flashes
 * and per-weapon ammo rail colors never bleed across instances.
 */
export function cloneGlbModel(key: ModelKey, cloneMaterials = true): Group | null {
  const tpl = cache.get(key);
  if (!tpl) return null;
  const clone = tpl.clone(true);
  if (cloneMaterials) {
    const matMap = new Map<Material, Material>();
    const cloneMat = (m: Material): Material => {
      let cm = matMap.get(m);
      if (!cm) {
        cm = m.clone();
        matMap.set(m, cm);
      }
      return cm;
    };
    clone.traverse((obj) => {
      if (obj instanceof Mesh && obj.material) {
        const cur = obj.material as Material | Material[];
        obj.material = Array.isArray(cur) ? cur.map(cloneMat) : cloneMat(cur);
      }
    });
  }
  return clone;
}
