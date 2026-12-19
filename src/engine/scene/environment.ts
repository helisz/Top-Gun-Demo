import * as THREE from 'three';
import type { TimeOfDay } from '../../core/types';

export interface EnvironmentObjects {
  group: THREE.Group;
  ocean: THREE.Mesh;
  clouds: THREE.Group;
  applyTimeOfDay: (mode: TimeOfDay) => void;
  update: (timeSec: number) => void;
}

interface EnvPreset {
  topColor: number;
  midColor: number;
  horizonColor: number;
  sunColor: number;
  sunPos: [number, number, number];
  sunLightColor: number;
  sunLightIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  rimColor: number;
  rimIntensity: number;
  fogColor: number;
  fogDensity: number;
  oceanDeep: number;
  oceanShallow: number;
  oceanSpec: number;
  cloudColor: number;
  cloudOpacity: number;
}

const PRESETS: Record<TimeOfDay, EnvPreset> = {
  day: {
    topColor: 0x16569e,
    midColor: 0x5ca4db,
    horizonColor: 0xd8ebf7,
    sunColor: 0xfff8dc,
    sunPos: [3600, 3900, -5600],
    sunLightColor: 0xffffff,
    sunLightIntensity: 2.5,
    hemiSky: 0xdaf0ff,
    hemiGround: 0x225577,
    hemiIntensity: 1.05,
    rimColor: 0x99ccff,
    rimIntensity: 0.55,
    fogColor: 0x9ec8e8,
    fogDensity: 0.000125,
    oceanDeep: 0x0b4b78,
    oceanShallow: 0x1a7ca8,
    oceanSpec: 0xffffff,
    cloudColor: 0xffffff,
    cloudOpacity: 0.78,
  },
  sunset: {
    topColor: 0x0b2144,
    midColor: 0x3a6e9e,
    horizonColor: 0xdfb28b,
    sunColor: 0xffe4b5,
    sunPos: [4200, 1300, -6800],
    sunLightColor: 0xffead2,
    sunLightIntensity: 2.2,
    hemiSky: 0xaad0ff,
    hemiGround: 0x16334d,
    hemiIntensity: 0.9,
    rimColor: 0x6da9ff,
    rimIntensity: 0.65,
    fogColor: 0x6e9bc2,
    fogDensity: 0.000145,
    oceanDeep: 0x0a2e4d,
    oceanShallow: 0x1d587c,
    oceanSpec: 0xffcf99,
    cloudColor: 0xf4f0ec,
    cloudOpacity: 0.72,
  },
  night: {
    topColor: 0x020712,
    midColor: 0x0a1c38,
    horizonColor: 0x1c314e,
    sunColor: 0xdbeafe,
    sunPos: [-3600, 2600, -6200],
    sunLightColor: 0x93c5fd,
    sunLightIntensity: 1.05,
    hemiSky: 0x334e70,
    hemiGround: 0x06111e,
    hemiIntensity: 0.65,
    rimColor: 0x38bdf8,
    rimIntensity: 0.45,
    fogColor: 0x0d1d33,
    fogDensity: 0.00017,
    oceanDeep: 0x020d1c,
    oceanShallow: 0x0a2342,
    oceanSpec: 0x93c5fd,
    cloudColor: 0x334155,
    cloudOpacity: 0.45,
  },
};

export function createPacificEnvironment(scene: THREE.Scene, initialMode: TimeOfDay = 'sunset'): EnvironmentObjects {
  const group = new THREE.Group();
  const fog = new THREE.FogExp2(0x6e9bc2, 0.000145);
  scene.fog = fog;

  // Gradient sky dome
  const skyGeo = new THREE.SphereGeometry(9500, 24, 16);
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x0b2144) },
    midColor: { value: new THREE.Color(0x3a6e9e) },
    horizonColor: { value: new THREE.Color(0xdfb28b) },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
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

  // Sun / Moon disc
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xffe4b5 });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(220, 16, 12), sunMat);
  group.add(sunDisc);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xaad0ff, 0x16334d, 0.9);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xffead2, 2.2);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x6da9ff, 0.65);
  rimLight.position.set(-1000, 400, 1800);
  scene.add(rimLight);

  // Animated GLSL Ocean Wave Shader
  const oceanGeo = new THREE.PlaneGeometry(24000, 24000, 40, 40);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x0a2e4d) },
    uShallow: { value: new THREE.Color(0x1d587c) },
    uSpecColor: { value: new THREE.Color(0xffcf99) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.2, -0.8).normalize() },
    uFogColor: { value: new THREE.Color(0x6e9bc2) },
    uFogDensity: { value: 0.000145 },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uSpecColor;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      varying vec3 vWorldPos;

      void main() {
        vec2 p = vWorldPos.xz * 0.012;
        float w1 = sin(p.x * 1.4 + uTime * 0.85) * cos(p.y * 1.1 - uTime * 0.6);
        float w2 = sin((p.x * 0.7 - p.y * 1.3) * 2.1 + uTime * 1.25);
        float wave = w1 * 0.55 + w2 * 0.45;

        vec3 n = normalize(vec3(
          cos(p.x * 1.4 + uTime * 0.85) * 0.14,
          1.0,
          sin(p.y * 1.1 - uTime * 0.6) * 0.14
        ));

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.0);
        vec3 baseCol = mix(uDeep, uShallow, clamp(wave * 0.4 + 0.5 + fresnel * 0.35, 0.0, 1.0));

        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 48.0);
        vec3 col = baseCol + uSpecColor * spec * 0.55;

        // Subtle tactical range grid shimmer
        vec2 grid = abs(fract(vWorldPos.xz / 400.0 - 0.5) - 0.5) / 0.018;
        float line = 1.0 - min(min(grid.x, grid.y), 1.0);
        col = mix(col, uSpecColor * 0.55 + uShallow, line * 0.08);

        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = 0;
  group.add(ocean);

  // Scattered volcanic island silhouettes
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

  // Layered cloud deck clusters
  const clouds = new THREE.Group();
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf4f8fc,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.72,
  });
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);

  for (let i = 0; i < 66; i++) {
    const cluster = new THREE.Group();
    const angle = (i / 66) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4;
    const radius = 380 + ((i * 197) % 3800);
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 620 + ((i * 89) % 720);
    cluster.position.set(cx, cy, cz);

    const puffs = 3 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const puff = new THREE.Mesh(puffGeo, cloudMat);
      puff.scale.set(
        90 + ((i * 31 + p * 23) % 115),
        22 + ((i * 17 + p * 11) % 26),
        75 + ((i * 29 + p * 19) % 98)
      );
      puff.position.set((p - 1.2) * 75, (p % 2) * 14, ((p * 37) % 40) - 20);
      cluster.add(puff);
    }
    clouds.add(cluster);
  }
  group.add(clouds);

  const applyTimeOfDay = (mode: TimeOfDay) => {
    const p = PRESETS[mode];
    skyUniforms.topColor.value.setHex(p.topColor);
    skyUniforms.midColor.value.setHex(p.midColor);
    skyUniforms.horizonColor.value.setHex(p.horizonColor);

    sunMat.color.setHex(p.sunColor);
    sunDisc.position.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]);

    sunLight.color.setHex(p.sunLightColor);
    sunLight.intensity = p.sunLightIntensity;
    sunLight.position.set(p.sunPos[0] * 0.35, p.sunPos[1] * 0.6, p.sunPos[2] * 0.35);

    hemi.color.setHex(p.hemiSky);
    hemi.groundColor.setHex(p.hemiGround);
    hemi.intensity = p.hemiIntensity;

    rimLight.color.setHex(p.rimColor);
    rimLight.intensity = p.rimIntensity;

    fog.color.setHex(p.fogColor);
    fog.density = p.fogDensity;

    oceanUniforms.uDeep.value.setHex(p.oceanDeep);
    oceanUniforms.uShallow.value.setHex(p.oceanShallow);
    oceanUniforms.uSpecColor.value.setHex(p.oceanSpec);
    oceanUniforms.uSunDir.value.set(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();
    oceanUniforms.uFogColor.value.setHex(p.fogColor);
    oceanUniforms.uFogDensity.value = p.fogDensity;

    cloudMat.color.setHex(p.cloudColor);
    cloudMat.opacity = p.cloudOpacity;
  };

  applyTimeOfDay(initialMode);
  scene.add(group);

  return {
    group,
    ocean,
    clouds,
    applyTimeOfDay,
    update: (timeSec: number) => {
      oceanUniforms.uTime.value = timeSec;
    },
  };
}
