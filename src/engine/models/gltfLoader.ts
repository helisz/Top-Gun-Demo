import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { AircraftSpec } from '../../core/types';
import { createAfterburnerRig } from './afterburner';
import type { JetVisual } from './proceduralJet';

export interface ModelManifestEntry {
  url: string;
  targetLength?: number;
  rotationY?: number;
  stripLandingGear?: boolean;
}

export const AIRCRAFT_MODEL_MANIFEST: Partial<Record<AircraftSpec['id'], ModelManifestEntry>> = {
  long20: {
    url: `${import.meta.env.BASE_URL}models/plaaf_j20_weilong.glb`,
    targetLength: 19.5,
    rotationY: 0,
    stripLandingGear: true,
  },
};

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

const normalizedCache = new Map<string, Promise<THREE.Group>>();

/**
 * Strips landing gear tires, struts, and hanging belly gear doors from a
 * grounded J-20 GLB while keeping the fuselage belly and ventral fins intact.
 * Operates in the GLB's original world space (ground Y=0, belly Y≈80+, nose -Z).
 */
function stripJ20LandingGear(root: THREE.Group): void {
  root.updateMatrixWorld(true);
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const isGearVertex = (v: THREE.Vector3): boolean => {
    if (v.y < 50) return true;
    // Hanging nose/main gear bay doors under the mid-forward fuselage
    if (v.y < 57 && v.z > -635 && v.z < -220 && v.x > 165 && v.x < 355) return true;
    return false;
  };

  const toRemove: THREE.Object3D[] = [];

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const geom = mesh.geometry as THREE.BufferGeometry;
    const pos = geom.getAttribute('position');
    if (!pos) return;

    const index = geom.getIndex();
    const mw = mesh.matrixWorld;

    if (index) {
      const src = index.array;
      const kept: number[] = [];
      for (let i = 0; i + 2 < src.length; i += 3) {
        const a = src[i];
        const b = src[i + 1];
        const c = src[i + 2];
        vA.fromBufferAttribute(pos, a).applyMatrix4(mw);
        vB.fromBufferAttribute(pos, b).applyMatrix4(mw);
        vC.fromBufferAttribute(pos, c).applyMatrix4(mw);
        if (isGearVertex(vA) || isGearVertex(vB) || isGearVertex(vC)) {
          continue;
        }
        kept.push(a, b, c);
      }
      if (kept.length === 0) {
        toRemove.push(mesh);
      } else if (kept.length < src.length) {
        const nextIndex = pos.count > 65535 ? new Uint32Array(kept) : new Uint16Array(kept);
        geom.setIndex(new THREE.BufferAttribute(nextIndex, 1));
      }
    } else {
      // Non-indexed fallback
      const box = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute).applyMatrix4(mw);
      if (box.max.y < 56) {
        toRemove.push(mesh);
      }
    }
  });

  for (const obj of toRemove) {
    obj.parent?.remove(obj);
  }
}

async function loadNormalizedGltf(entry: ModelManifestEntry): Promise<THREE.Group> {
  const cached = normalizedCache.get(entry.url);
  if (cached) return cached;

  const promise = loader.loadAsync(entry.url).then((gltf) => {
    const raw = gltf.scene;
    if (entry.stripLandingGear) {
      stripJ20LandingGear(raw);
    }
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

    // Tune PBR materials to catch IBL sky & sunset reflections like Sketchfab
    wrapper.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!(m instanceof THREE.MeshStandardMaterial)) continue;
          const lower = (m.name || '').toLowerCase();
          const isGlass =
            m.transparent ||
            lower.includes('glass') ||
            lower.includes('hud') ||
            lower.includes('mirror');

          if (isGlass) {
            m.roughness = Math.min(m.roughness, 0.14);
            m.metalness = Math.max(m.metalness, 0.35);
            m.envMapIntensity = 1.9;
            m.side = THREE.DoubleSide;
          } else {
            // Original GLB exported matte plastic (metalness 0, roughness 0.6)
            if (m.metalness < 0.12) m.metalness = 0.32;
            m.roughness = Math.min(m.roughness, 0.44);
            m.envMapIntensity = 1.35;
          }
          m.needsUpdate = true;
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
  _isAce = false
): Promise<JetVisual | null> {
  const entry = manifestEntry ?? AIRCRAFT_MODEL_MANIFEST[spec.id];
  if (!entry?.url) return null;

  try {
    const template = await loadNormalizedGltf(entry);
    const cloned = template.clone(true);

    const rig = createAfterburnerRig(spec.id === 'long20' ? 'amber' : 'cyan');
    const root = new THREE.Group();
    root.add(cloned);

    // Position afterburner plumes cleanly at the rear twin nozzles of the normalized jet
    const nozzleZ = (entry.targetLength ?? 19.5) * 0.48;
    rig.left.position.set(-0.74, -0.05, nozzleZ);
    rig.right.position.set(0.74, -0.05, nozzleZ);
    root.add(rig.left);
    root.add(rig.right);

    return {
      root,
      burnerLeft: rig.left,
      burnerRight: rig.right,
      updateBurner: rig.update,
    };
  } catch (err) {
    console.warn(`[gltfLoader] Failed to load ${entry.url}, using procedural fallback.`, err);
    return null;
  }
}
