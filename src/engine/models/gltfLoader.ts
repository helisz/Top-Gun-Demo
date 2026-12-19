import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { AircraftSpec } from '../../core/types';
import { createProceduralJet, type JetVisual } from './proceduralJet';

export interface ModelManifestEntry {
  url: string;
  scale?: number;
  rotationY?: number;
}

const loader = new GLTFLoader();
const gltfCache = new Map<string, THREE.Group>();

/**
 * Loads an external GLTF/GLB jet model when available,
 * seamlessly falling back to the procedural jet visual.
 */
export async function loadJetModelWithFallback(
  spec: AircraftSpec,
  manifestEntry?: ModelManifestEntry,
  isAce = false
): Promise<JetVisual> {
  const fallback = createProceduralJet(spec, isAce);
  if (!manifestEntry?.url) return fallback;

  try {
    let base = gltfCache.get(manifestEntry.url);
    if (!base) {
      const gltf = await loader.loadAsync(manifestEntry.url);
      base = gltf.scene;
      gltfCache.set(manifestEntry.url, base);
    }

    const cloned = base.clone(true);
    const s = manifestEntry.scale ?? 1;
    cloned.scale.setScalar(s);
    if (manifestEntry.rotationY) {
      cloned.rotation.y = manifestEntry.rotationY;
    }

    const root = new THREE.Group();
    root.add(cloned);
    root.add(fallback.burnerLeft);
    root.add(fallback.burnerRight);
    return {
      root,
      burnerLeft: fallback.burnerLeft,
      burnerRight: fallback.burnerRight,
    };
  } catch {
    return fallback;
  }
}
