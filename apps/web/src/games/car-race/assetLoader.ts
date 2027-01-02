import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

interface AssetManifest {
  cars?: string[];
  buildings?: string[];
}

const gltfLoader = new GLTFLoader();
const carAssetCache = new Map<string, Promise<THREE.Group | null>>();
const buildingAssetCache = new Map<string, Promise<THREE.Group | null>>();
let manifestPromise: Promise<AssetManifest> | null = null;

function getAssetManifest(): Promise<AssetManifest> {
  if (!manifestPromise) {
    manifestPromise = fetch('/assets/manifest.json')
      .then((res) => (res.ok ? (res.json() as Promise<AssetManifest>) : {}))
      .catch(() => ({}));
  }
  return manifestPromise;
}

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
 * Attempts to load a `.glb` vehicle model from `/assets/cars/<carId>.glb`
 * only if listed in `/assets/manifest.json` (prevents 404 network errors).
 */
export async function loadCarGltf(carId: string): Promise<THREE.Group | null> {
  const manifest = await getAssetManifest();
  if (!manifest.cars?.includes(carId)) {
    return null;
  }
  const base = await loadGltfCached(carAssetCache, `/assets/cars/${carId}.glb`);
  return base ? base.clone(true) : null;
}

/**
 * Attempts to load a `.glb` building model from `/assets/buildings/<kind>.glb`
 * only if listed in `/assets/manifest.json`.
 */
export async function loadBuildingGltf(kind: string): Promise<THREE.Group | null> {
  const manifest = await getAssetManifest();
  if (!manifest.buildings?.includes(kind)) {
    return null;
  }
  const base = await loadGltfCached(
    buildingAssetCache,
    `/assets/buildings/${kind}.glb`
  );
  return base ? base.clone(true) : null;
}
