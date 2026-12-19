import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AircraftSpec } from '../../core/types';
import { createProceduralJet, type JetVisual } from './proceduralJet';

export interface ModelManifestEntry {
  url: string;
  targetLength?: number;
  rotationY?: number;
}

export const AIRCRAFT_MODEL_MANIFEST: Partial<Record<AircraftSpec['id'], ModelManifestEntry>> = {
  long20: {
    url: `${import.meta.env.BASE_URL}models/plaaf_j20_weilong.glb`,
    targetLength: 19.5,
    rotationY: 0,
  },
};

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const normalizedCache = new Map<string, Promise<THREE.Group>>();

async function loadNormalizedGltf(entry: ModelManifestEntry): Promise<THREE.Group> {
  const cached = normalizedCache.get(entry.url);
  if (cached) return cached;

  const promise = loader.loadAsync(entry.url).then((gltf) => {
    const raw = gltf.scene;
    raw.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(raw);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const longest = Math.max(size.x, size.y, size.z, 1e-4);
    const targetLen = entry.targetLength ?? 19;
    const scale = targetLen / longest;

    const wrapper = new THREE.Group();
    raw.position.set(-center.x, -center.y, -center.z);
    wrapper.add(raw);
    wrapper.scale.setScalar(scale);

    if (entry.rotationY) {
      wrapper.rotation.y = entry.rotationY;
    }

    // Ensure consistent shading on both sides in case any sub-meshes are thin plates
    wrapper.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'side' in m) {
            m.side = THREE.DoubleSide;
          }
        }
      }
    });

    return wrapper;
  });

  normalizedCache.set(entry.url, promise);
  return promise;
}

/**
 * Loads an external GLTF/GLB jet model when available, auto-centering and scaling
 * it to match the game's coordinate frame (-Z forward), with procedural fallback.
 */
export async function loadJetModelWithFallback(
  spec: AircraftSpec,
  manifestEntry?: ModelManifestEntry,
  isAce = false
): Promise<JetVisual | null> {
  const entry = manifestEntry ?? AIRCRAFT_MODEL_MANIFEST[spec.id];
  if (!entry?.url) return null;

  try {
    const template = await loadNormalizedGltf(entry);
    const cloned = template.clone(true);

    const fallbackBurners = createProceduralJet(spec, isAce);
    const root = new THREE.Group();
    root.add(cloned);

    // Position afterburner cones cleanly at the rear of the normalized jet
    const burnerLen = (entry.targetLength ?? 19.5) * 0.45;
    fallbackBurners.burnerLeft.position.set(-0.72, -0.1, burnerLen);
    fallbackBurners.burnerRight.position.set(0.72, -0.1, burnerLen);
    root.add(fallbackBurners.burnerLeft);
    root.add(fallbackBurners.burnerRight);

    return {
      root,
      burnerLeft: fallbackBurners.burnerLeft,
      burnerRight: fallbackBurners.burnerRight,
    };
  } catch (err) {
    console.warn(`[gltfLoader] Failed to load ${entry.url}, using procedural fallback.`, err);
    return null;
  }
}
