import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const gltfLoader = new GLTFLoader();
const carAssetCache = new Map<string, Promise<THREE.Group | null>>();
const buildingAssetCache = new Map<string, Promise<THREE.Group | null>>();

function loadGltfCached(
  cache: Map<string, Promise<THREE.Group | null>>,
  url: string
): Promise<THREE.Group | null> {
  let pending = cache.get(url);
  if (!pending) {
    pending = new Promise<THREE.Group | null>((resolve) => {
      gltfLoader.load(
        url,
        (gltf) => {
          const root = gltf.scene;
          root.traverse((obj) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
          resolve(root);
        },
        undefined,
        () => resolve(null)
      );
    });
    cache.set(url, pending);
  }
  return pending;
}

/**
 * Attempts to load a `.glb` vehicle model from `/assets/cars/<carId>.glb`.
 * Returns a cloned `THREE.Group` when present, or `null` so callers can use
 * the multi-part PBR fallback assembly without throwing console errors.
 */
export async function loadCarGltf(carId: string): Promise<THREE.Group | null> {
  const base = await loadGltfCached(carAssetCache, `/assets/cars/${carId}.glb`);
  return base ? base.clone(true) : null;
}

/**
 * Attempts to load a `.glb` building model from `/assets/buildings/<kind>.glb`.
 * Returns a cloned `THREE.Group` when present, or `null` for procedural PBR fallback.
 */
export async function loadBuildingGltf(kind: string): Promise<THREE.Group | null> {
  const base = await loadGltfCached(
    buildingAssetCache,
    `/assets/buildings/${kind}.glb`
  );
  return base ? base.clone(true) : null;
}
