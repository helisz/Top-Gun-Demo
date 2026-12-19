import * as THREE from 'three';
import type { AircraftSpec } from '../../core/types';

export interface JetVisual {
  root: THREE.Group;
  burnerLeft: THREE.Mesh;
  burnerRight: THREE.Mesh;
}

export function createProceduralJet(spec: AircraftSpec, isAce = false): JetVisual {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: isAce ? 0x1d232b : spec.hullColor,
    metalness: 0.62,
    roughness: 0.36,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x161b22,
    metalness: 0.5,
    roughness: 0.45,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: isAce ? 0xef4444 : spec.accentColor,
    metalness: 0.4,
    roughness: 0.35,
    emissive: isAce ? 0x7f1d1d : 0x000000,
    emissiveIntensity: 0.45,
  });

  const canopyMat = new THREE.MeshStandardMaterial({
    color: spec.id === 'long20' ? 0xd9a441 : 0x6ba8d6,
    metalness: 0.85,
    roughness: 0.14,
  });

  // Fuselage (nose points along -Z)
  const bodyGeo = new THREE.BoxGeometry(2.1, 0.95, 11.8);
  const body = new THREE.Mesh(bodyGeo, hullMat);
  body.position.set(0, 0, 0.4);
  root.add(body);

  // Chined stealth nose cone
  const noseGeo = new THREE.ConeGeometry(1.18, 5.4, 4);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.rotateZ(Math.PI / 4);
  const nose = new THREE.Mesh(noseGeo, hullMat);
  nose.scale.set(1.15, 0.55, 1.0);
  nose.position.set(0, 0.02, -7.8);
  root.add(nose);

  // Bubble Canopy
  const canopyGeo = new THREE.SphereGeometry(0.95, 12, 8);
  canopyGeo.scale(0.88, 0.65, 2.55);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.62, -3.5);
  root.add(canopy);

  // Side intakes
  const intakeGeo = new THREE.BoxGeometry(0.75, 0.72, 4.4);
  const leftIntake = new THREE.Mesh(intakeGeo, darkMat);
  leftIntake.position.set(-1.35, -0.05, -0.7);
  root.add(leftIntake);

  const rightIntake = new THREE.Mesh(intakeGeo, darkMat);
  rightIntake.position.set(1.35, -0.05, -0.7);
  root.add(rightIntake);

  if (spec.id === 'long20') {
    // J-20X style: delta main wing + forward canards + canted twin tails
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -1.8);
    wingShape.lineTo(5.9, 3.2);
    wingShape.lineTo(5.4, 4.4);
    wingShape.lineTo(0, 4.6);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.16, bevelEnabled: false });
    wingGeo.rotateX(Math.PI / 2);

    const wingR = new THREE.Mesh(wingGeo, hullMat);
    wingR.position.set(0.8, 0, -0.4);
    root.add(wingR);

    const wingL = new THREE.Mesh(wingGeo, hullMat);
    wingL.scale.x = -1;
    wingL.position.set(-0.8, 0, -0.4);
    root.add(wingL);

    // Forward canards
    const canardGeo = new THREE.BoxGeometry(2.6, 0.12, 1.35);
    const canardL = new THREE.Mesh(canardGeo, hullMat);
    canardL.position.set(-2.05, 0.12, -3.8);
    canardL.rotation.y = 0.38;
    root.add(canardL);

    const canardR = new THREE.Mesh(canardGeo, hullMat);
    canardR.position.set(2.05, 0.12, -3.8);
    canardR.rotation.y = -0.38;
    root.add(canardR);

    // Accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 5.2), accentMat);
    stripe.position.set(0, 0.51, 2.2);
    root.add(stripe);
  } else {
    // F-22X style: diamond cropped delta wing + horizontal stabilizers
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -2.0);
    wingShape.lineTo(6.2, 1.9);
    wingShape.lineTo(5.6, 3.4);
    wingShape.lineTo(0, 2.8);
    wingShape.closePath();

    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.16, bevelEnabled: false });
    wingGeo.rotateX(Math.PI / 2);

    const wingR = new THREE.Mesh(wingGeo, hullMat);
    wingR.position.set(0.8, 0, 0.2);
    root.add(wingR);

    const wingL = new THREE.Mesh(wingGeo, hullMat);
    wingL.scale.x = -1;
    wingL.position.set(-0.8, 0, 0.2);
    root.add(wingL);

    // Horizontal stabilizers
    const stabGeo = new THREE.BoxGeometry(3.4, 0.12, 1.85);
    const stabL = new THREE.Mesh(stabGeo, hullMat);
    stabL.position.set(-2.4, 0, 5.2);
    stabL.rotation.y = 0.3;
    root.add(stabL);

    const stabR = new THREE.Mesh(stabGeo, hullMat);
    stabR.position.set(2.4, 0, 5.2);
    stabR.rotation.y = -0.3;
    root.add(stabR);

    // Wingtip accent strips
    const tipGeo = new THREE.BoxGeometry(0.32, 0.18, 1.6);
    const tipL = new THREE.Mesh(tipGeo, accentMat);
    tipL.position.set(-6.5, 0.05, 2.8);
    root.add(tipL);
    const tipR = new THREE.Mesh(tipGeo, accentMat);
    tipR.position.set(6.5, 0.05, 2.8);
    root.add(tipR);
  }

  // Twin canted vertical tails
  const tailGeo = new THREE.BoxGeometry(0.16, 2.4, 2.2);
  const tailL = new THREE.Mesh(tailGeo, hullMat);
  tailL.position.set(-1.55, 1.25, 4.8);
  tailL.rotation.z = 0.42;
  root.add(tailL);

  const tailR = new THREE.Mesh(tailGeo, hullMat);
  tailR.position.set(1.55, 1.25, 4.8);
  tailR.rotation.z = -0.42;
  root.add(tailR);

  // Twin tail accents
  const finAccentGeo = new THREE.BoxGeometry(0.19, 0.42, 1.4);
  const finL = new THREE.Mesh(finAccentGeo, accentMat);
  finL.position.set(-1.95, 2.05, 5.0);
  finL.rotation.z = 0.42;
  root.add(finL);
  const finR = new THREE.Mesh(finAccentGeo, accentMat);
  finR.position.set(1.95, 2.05, 5.0);
  finR.rotation.z = -0.42;
  root.add(finR);

  // Twin nozzles
  const nozzleGeo = new THREE.CylinderGeometry(0.45, 0.56, 1.3, 10);
  nozzleGeo.rotateX(Math.PI / 2);
  const nozL = new THREE.Mesh(nozzleGeo, darkMat);
  nozL.position.set(-0.68, 0, 6.4);
  root.add(nozL);

  const nozR = new THREE.Mesh(nozzleGeo, darkMat);
  nozR.position.set(0.68, 0, 6.4);
  root.add(nozR);

  // Glowing afterburner cones
  const burnerGeo = new THREE.ConeGeometry(0.38, 3.8, 10);
  burnerGeo.rotateX(Math.PI / 2);
  burnerGeo.translate(0, 0, 1.9);
  const burnerMat = new THREE.MeshBasicMaterial({
    color: spec.id === 'long20' ? 0xffb347 : 0x5cc8ff,
    transparent: true,
    opacity: 0.85,
  });

  const burnerLeft = new THREE.Mesh(burnerGeo, burnerMat);
  burnerLeft.position.set(-0.68, 0, 6.9);
  root.add(burnerLeft);

  const burnerRight = new THREE.Mesh(burnerGeo, burnerMat);
  burnerRight.position.set(0.68, 0, 6.9);
  root.add(burnerRight);

  return { root, burnerLeft, burnerRight };
}
