import * as THREE from 'three';
import type { TimeOfDay } from '../../core/types';

export interface EnvironmentObjects {
  group: THREE.Group;
  ocean: THREE.Mesh;
  clouds: THREE.Group;
  applyTimeOfDay: (mode: TimeOfDay) => void;
  update: (timeSec: number) => void;
  dispose: () => void;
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
    sunColor: 0xfff8e2,
    sunPos: [3600, 3900, -5600],
    sunLightColor: 0xffffff,
    sunLightIntensity: 2.5,
    hemiSky: 0xdaf0ff,
    hemiGround: 0x225577,
    hemiIntensity: 1.0,
    rimColor: 0x99ccff,
    rimIntensity: 0.55,
    fogColor: 0xc2def2,
    fogDensity: 0.000115,
    oceanDeep: 0x09436e,
    oceanShallow: 0x1b7ca8,
    oceanSpec: 0xfffaf0,
    cloudColor: 0xffffff,
    cloudOpacity: 0.8,
  },
  sunset: {
    topColor: 0x1e4f8c,
    midColor: 0x629ad0,
    horizonColor: 0xffd2a6,
    sunColor: 0xfff3cc,
    sunPos: [4200, 1850, -6500],
    sunLightColor: 0xfff4df,
    sunLightIntensity: 2.95,
    hemiSky: 0xd9ecff,
    hemiGround: 0x3b6380,
    hemiIntensity: 1.15,
    rimColor: 0x99ccff,
    rimIntensity: 0.85,
    fogColor: 0xc9d8e4,
    fogDensity: 0.000105,
    oceanDeep: 0x0e4a73,
    oceanShallow: 0x2c83ab,
    oceanSpec: 0xffe4b5,
    cloudColor: 0xfffaf4,
    cloudOpacity: 0.82,
  },
};

export function createPacificEnvironment(
  scene: THREE.Scene,
  initialMode: TimeOfDay = 'sunset',
  renderer?: THREE.WebGLRenderer
): EnvironmentObjects {
  const group = new THREE.Group();
  const fog = new THREE.FogExp2(0xc9d8e4, 0.000105);
  scene.fog = fog;

  // Gradient sky dome with Mie solar forward-scattering halo & corona
  const skyGeo = new THREE.SphereGeometry(9500, 32, 20);
  const skyUniforms = {
    topColor: { value: new THREE.Color(0x1e4f8c) },
    midColor: { value: new THREE.Color(0x629ad0) },
    horizonColor: { value: new THREE.Color(0xffd2a6) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
    uSunColor: { value: new THREE.Color(0xfff3cc) },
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
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.26, h));
        col = mix(col, topColor, smoothstep(0.20, 0.82, h));

        // Subtle Mie scattering halo & crisp solar corona
        float sunAmt = max(dot(dir, uSunDir), 0.0);
        float mieWide = pow(sunAmt, 7.0) * 0.28;
        float mieTight = pow(sunAmt, 42.0) * 0.45;
        float corona = pow(sunAmt, 380.0) * 1.4;
        col += uSunColor * (mieWide + mieTight + corona);

        // Warm horizon atmospheric glow near sun azimuth
        float horizonMask = exp(-abs(h) * 6.5);
        col += uSunColor * pow(sunAmt, 3.0) * horizonMask * 0.16;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  group.add(sky);

  // Sun disc (emissive-bright for subtle Bloom)
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(210, 16, 12), sunMat);
  group.add(sunDisc);

  // Lighting
  const hemi = new THREE.HemisphereLight(0xd9ecff, 0x3b6380, 1.15);
  scene.add(hemi);

  const sunLight = new THREE.DirectionalLight(0xfff4df, 2.95);
  scene.add(sunLight);

  const rimLight = new THREE.DirectionalLight(0x99ccff, 0.85);
  rimLight.position.set(-1000, 400, 1800);
  scene.add(rimLight);

  // Multi-octave rotated FBM-style ocean wave shader with sun glitter (no hard grid!)
  const oceanGeo = new THREE.PlaneGeometry(24000, 24000, 40, 40);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanUniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x0e4a73) },
    uShallow: { value: new THREE.Color(0x2c83ab) },
    uSpecColor: { value: new THREE.Color(0xffe4b5) },
    uSunDir: { value: new THREE.Vector3(0.5, 0.25, -0.8).normalize() },
    uFogColor: { value: new THREE.Color(0xc9d8e4) },
    uFogDensity: { value: 0.000105 },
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

      float waveHeight(vec2 p, float t) {
        // Rotated multi-direction swells to avoid repetitive grid patterns
        float w = 0.0;
        vec2 d1 = vec2(0.84, 0.54);
        vec2 d2 = vec2(-0.52, 0.85);
        vec2 d3 = vec2(0.28, -0.96);
        vec2 d4 = vec2(-0.92, -0.39);
        w += sin(dot(p, d1) * 0.015 + t * 0.9) * 0.42;
        w += sin(dot(p, d2) * 0.027 - t * 1.15) * 0.28;
        w += sin(dot(p, d3) * 0.049 + t * 1.55) * 0.18;
        w += sin(dot(p, d4) * 0.089 - t * 2.05) * 0.10;
        return w;
      }

      void main() {
        vec2 p = vWorldPos.xz;
        float eps = 2.6;
        float hC = waveHeight(p, uTime);
        float hX = waveHeight(p + vec2(eps, 0.0), uTime);
        float hZ = waveHeight(p + vec2(0.0, eps), uTime);

        vec3 n = normalize(vec3((hC - hX) * 0.42, 1.0, (hC - hZ) * 0.42));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);

        // Reflect sky warmth into water based on Fresnel grazing angle
        vec3 reflColor = mix(uShallow, uFogColor, 0.55);
        vec3 baseCol = mix(uDeep, uShallow, clamp(hC * 0.45 + 0.5, 0.0, 1.0));
        vec3 col = mix(baseCol, reflColor, clamp(fresnel * 0.72, 0.0, 0.85));

        // Dual specular sun glitter path
        vec3 halfVec = normalize(uSunDir + viewDir);
        float specBroad = pow(max(dot(n, halfVec), 0.0), 22.0) * 0.22;
        float specSharp = pow(max(dot(n, halfVec), 0.0), 220.0) * 1.15;
        col += uSpecColor * (specBroad + specSharp);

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

  // PMREMGenerator IBL baking scene (gives PBR jets & canopy glass crisp real reflections)
  const pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
  if (pmrem) pmrem.compileEquirectangularShader();
  let envRT: THREE.WebGLRenderTarget | null = null;

  const bakeEnvironment = (p: EnvPreset) => {
    if (!pmrem) return;
    try {
      const envScene = new THREE.Scene();
      const envSkyMat = skyMat.clone();
      envSkyMat.uniforms = {
        topColor: { value: new THREE.Color(p.topColor) },
        midColor: { value: new THREE.Color(p.midColor) },
        horizonColor: { value: new THREE.Color(p.horizonColor) },
        uSunDir: { value: new THREE.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize() },
        uSunColor: { value: new THREE.Color(p.sunColor) },
      };
      const envSky = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), envSkyMat);
      envScene.add(envSky);

      const envGround = new THREE.Mesh(
        new THREE.SphereGeometry(49, 16, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
        new THREE.MeshBasicMaterial({ color: p.oceanDeep, side: THREE.BackSide })
      );
      envScene.add(envGround);

      if (envRT) envRT.dispose();
      envRT = pmrem.fromScene(envScene, 0.03);
      scene.environment = envRT.texture;
      envSky.geometry.dispose();
      envSkyMat.dispose();
      envGround.geometry.dispose();
      (envGround.material as THREE.Material).dispose();
    } catch {
      // Safe no-op if PMREM fails on very constrained WebGL drivers
    }
  };

  const applyTimeOfDay = (mode: TimeOfDay) => {
    const p = PRESETS[mode] ?? PRESETS.sunset;
    const sunDir = new THREE.Vector3(p.sunPos[0], p.sunPos[1], p.sunPos[2]).normalize();

    skyUniforms.topColor.value.setHex(p.topColor);
    skyUniforms.midColor.value.setHex(p.midColor);
    skyUniforms.horizonColor.value.setHex(p.horizonColor);
    skyUniforms.uSunDir.value.copy(sunDir);
    skyUniforms.uSunColor.value.setHex(p.sunColor);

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
    oceanUniforms.uSunDir.value.copy(sunDir);
    oceanUniforms.uFogColor.value.setHex(p.fogColor);
    oceanUniforms.uFogDensity.value = p.fogDensity;

    cloudMat.color.setHex(p.cloudColor);
    cloudMat.opacity = p.cloudOpacity;

    bakeEnvironment(p);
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
    dispose: () => {
      if (envRT) {
        envRT.dispose();
        envRT = null;
      }
      if (pmrem) {
        pmrem.dispose();
      }
      scene.environment = null;
    },
  };
}
