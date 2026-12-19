import * as THREE from 'three';

export interface EnvironmentObjects {
  group: THREE.Group;
  ocean: THREE.Mesh;
  clouds: THREE.Group;
}

export function createPacificEnvironment(scene: THREE.Scene): EnvironmentObjects {
  const group = new THREE.Group();

  // Atmospheric Pacific twilight fog
  scene.fog = new THREE.FogExp2(0x6e9bc2, 0.000145);

  // Gradient sky dome
  const skyGeo = new THREE.SphereGeometry(9500, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x0b2144) },
      midColor: { value: new THREE.Color(0x3a6e9e) },
      horizonColor: { value: new THREE.Color(0xdfb28b) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.28, h));
        col = mix(col, topColor, smoothstep(0.22, 0.82, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  // Sun disc near horizon
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(220, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0xffe4b5 })
  );
  sunDisc.position.set(4200, 1300, -6800);
  group.add(sunDisc);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xaad0ff, 0x16334d, 0.9);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffead2, 2.2);
  sunLight.position.set(1600, 1100, -2400);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x6da9ff, 0.65);
  rimLight.position.set(-1000, 400, 1800);
  scene.add(rimLight);

  // Ocean plane
  const oceanGeo = new THREE.PlaneGeometry(24000, 24000, 48, 48);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0e3f66,
    roughness: 0.26,
    metalness: 0.52,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = 0;
  group.add(ocean);

  // Subtle tactical grid lines on water for speed perception
  const grid = new THREE.GridHelper(16000, 80, 0x2e6f9e, 0x1a4f78);
  grid.position.y = 1.2;
  const gMat = grid.material as THREE.Material;
  gMat.transparent = true;
  gMat.opacity = 0.22;
  group.add(grid);

  // Scattered volcanic island silhouettes (Luzon / Okinawa Strait feel)
  const islandMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d3f,
    roughness: 0.92,
    metalness: 0.04,
  });
  const islandSeeds = [
    { x: -1600, z: -1800, r: 420, h: 165 },
    { x: 1950, z: -1100, r: 340, h: 130 },
    { x: -2400, z: 950, r: 520, h: 210 },
    { x: 1200, z: 2100, r: 380, h: 145 },
    { x: 250, z: -2900, r: 610, h: 245 },
  ];
  for (const s of islandSeeds) {
    const geo = new THREE.ConeGeometry(s.r, s.h, 9);
    const mesh = new THREE.Mesh(geo, islandMat);
    mesh.position.set(s.x, s.h * 0.42, s.z);
    mesh.scale.set(1.2, 1, 0.85);
    mesh.rotation.y = s.x * 0.01;
    group.add(mesh);
  }

  // Layered cloud deck clusters for strong sense of speed & altitude
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fc,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
  });
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);

  for (let i = 0; i < 62; i++) {
    const cluster = new THREE.Group();
    const angle = (i / 62) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4;
    const radius = 380 + (i * 197) % 3800;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 620 + ((i * 89) % 720);
    cluster.position.set(cx, cy, cz);

    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.scale.set(
        85 + ((i * 31 + p * 23) % 110),
        22 + ((i * 17 + p * 11) % 24),
        70 + ((i * 29 + p * 19) % 95)
      );
      puff.position.set((p - 1.2) * 75, (p % 2) * 14, ((p * 37) % 40) - 20);
      cluster.add(puff);
    }
    clouds.add(cluster);
  }
  group.add(clouds);

  scene.add(group);
  return { group, ocean, clouds };
}
