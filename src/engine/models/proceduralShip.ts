import * as THREE from 'three';

export function createProceduralShip(): THREE.Group {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x3f4a56,
    metalness: 0.45,
    roughness: 0.58,
  });
  const superMat = new THREE.MeshStandardMaterial({
    color: 0x52606e,
    metalness: 0.35,
    roughness: 0.62,
  });
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
  });

  // Main destroyer hull
  const hull = new THREE.Mesh(new THREE.BoxGeometry(16, 9, 92), hullMat);
  hull.position.set(0, 4.5, 0);
  root.add(hull);

  // Bow wedge
  const bow = new THREE.Mesh(new THREE.ConeGeometry(10, 26, 4), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.z = Math.PI / 4;
  bow.scale.set(1.1, 1, 0.55);
  bow.position.set(0, 5.2, -55);
  root.add(bow);

  // Bridge superstructure
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(12, 11, 24), superMat);
  bridge.position.set(0, 14, -8);
  root.add(bridge);

  // Radar mast
  const mast = new THREE.Mesh(new THREE.BoxGeometry(3, 14, 4), superMat);
  mast.position.set(0, 24, -10);
  root.add(mast);

  // Subtle target beacon atop mast for clear visibility
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.2, 8, 8), beaconMat);
  beacon.position.set(0, 32, -10);
  root.add(beacon);

  return root;
}
