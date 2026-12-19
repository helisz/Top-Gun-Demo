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

  // Procedural FBM terrain islands with elevation/slope vertex colors
  const createFbmIsland = (radius: number, maxHeight: number, seed: number): THREE.Mesh => {
    const segs = 28;
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2, segs, segs);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);

    const cSand = new THREE.Color(0xc9b58e);
    const cRock = new THREE.Color(0x5d666e);
    const cForest = new THREE.Color(0x2f533c);
    const cRidge = new THREE.Color(0x4b6c4a);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / radius;
      const nz = z / radius;
      const dist = Math.hypot(nx, nz);

      const n1 = Math.sin(nx * 3.1 + seed) * Math.cos(nz * 2.7 - seed * 0.6);
      const n2 = Math.sin((nx * 5.7 - nz * 4.9) + seed * 1.3) * 0.45;
      const n3 = Math.cos((nx * 10.3 + nz * 9.1) - seed * 0.9) * 0.2;
      const ridge = 0.6 + 0.4 * (n1 * 0.55 + n2 * 0.3 + n3 * 0.15);

      const falloff = Math.max(0, 1 - dist * dist * 1.15);
      const h = falloff * falloff * ridge * maxHeight - (dist > 0.88 ? 14 : 0);
      pos.setY(i, h);

      const hNorm = Math.max(0, Math.min(1, h / maxHeight));
      if (hNorm < 0.09) tmp.copy(cSand);
      else if (hNorm < 0.38) tmp.copy(cForest).lerp(cRock, Math.max(0, (hNorm - 0.15) * 1.4));
      else if (hNorm < 0.72) tmp.copy(cForest).lerp(cRidge, (hNorm - 0.38) / 0.34);
      else tmp.copy(cRidge).lerp(cRock, (hNorm - 0.72) / 0.28);

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02,
    });
    return new THREE.Mesh(geo, mat);
  };

  const islandSeeds = [
    { x: -1600, z: -1800, r: 520, h: 175 },
    { x: 1950, z: -1100, r: 440, h: 145 },
    { x: -2400, z: 950, r: 620, h: 225 },
    { x: 1200, z: 2100, r: 480, h: 155 },
    { x: 250, z: -2900, r: 720, h: 265 },
  ];
  for (const s of islandSeeds) {
    const mesh = createFbmIsland(s.r, s.h, s.x * 0.013);
    mesh.position.set(s.x, -4, s.z);
    group.add(mesh);
  }

  // Soft fluffy procedural cloud deck sprites
  const createCloudTexture = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, size, size);

    const puffs = [
      { x: 128, y: 126, r: 78, a: 0.56 },
      { x: 82, y: 138, r: 58, a: 0.44 },
      { x: 176, y: 136, r: 60, a: 0.42 },
      { x: 108, y: 102, r: 54, a: 0.48 },
      { x: 154, y: 108, r: 50, a: 0.4 },
      { x: 52, y: 152, r: 40, a: 0.28 },
      { x: 204, y: 150, r: 42, a: 0.28 },
    ];
    for (const p of puffs) {
      const g = ctx.createRadialGradient(p.x, p.y - p.r * 0.16, p.r * 0.08, p.x, p.y, p.r);
      g.addColorStop(0, `rgba(255,255,255,${p.a})`);
      g.addColorStop(0.55, `rgba(240,245,252,${p.a * 0.58})`);
      g.addColorStop(1, 'rgba(220,232,245,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  };

  const cloudTex = createCloudTexture();
  const clouds = new THREE.Group();
  const cloudMat = new THREE.SpriteMaterial({
    map: cloudTex ?? undefined,
    color: 0xfffaf4,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  for (let i = 0; i < 72; i++) {
    const cluster = new THREE.Group();
    const angle = (i / 72) * Math.PI * 2 + Math.sin(i * 7.3) * 0.4;
    const radius = 420 + ((i * 211) % 4200);
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 620 + ((i * 89) % 720);
    cluster.position.set(cx, cy, cz);

    const puffs = 2 + (i % 3);
    for (let p = 0; p < puffs; p++) {
      const sp = new THREE.Sprite(cloudMat);
      const w = 290 + ((i * 47 + p * 61) % 260);
      const h = w * (0.42 + ((i + p) % 3) * 0.08);
      sp.scale.set(w, h, 1);
      sp.position.set((p - 1) * 110, (p % 2) * 26, ((p * 43) % 60) - 30);
      cluster.add(sp);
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
      cloudTex?.dispose();
      cloudMat.dispose();
      scene.environment = null;
    },
  };
}
