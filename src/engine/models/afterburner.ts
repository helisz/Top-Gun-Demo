import * as THREE from 'three';

export interface AfterburnerRig {
  left: THREE.Group;
  right: THREE.Group;
  update: (timeSec: number, throttle: number, afterburner: boolean) => void;
}

/**
 * Builds twin multi-layered GLSL afterburner plumes featuring:
 * - Inner white-hot plasma core
 * - Outer translucent cone with animated Mach shock diamonds & radial Fresnel falloff
 * - Glowing exhaust nozzle core disc
 */
export function createAfterburnerRig(style: 'amber' | 'cyan'): AfterburnerRig {
  const outerColor = style === 'amber' ? new THREE.Color(0xff7a1a) : new THREE.Color(0x2da8ff);
  const coreColor = style === 'amber' ? new THREE.Color(0xfff1b8) : new THREE.Color(0xdcf6ff);
  const tipColor = style === 'amber' ? new THREE.Color(0x882200) : new THREE.Color(0x0b3a8c);

  const uniforms = {
    uTime: { value: 0 },
    uIntensity: { value: 0.65 },
    uOuterColor: { value: outerColor },
    uCoreColor: { value: coreColor },
    uTipColor: { value: tipColor },
  };

  // Outer Mach-diamond plasma plume (oriented along +Z, base at z=0)
  const outerGeo = new THREE.CylinderGeometry(0.11, 0.37, 4.4, 16, 12, true);
  outerGeo.rotateX(Math.PI / 2);
  outerGeo.translate(0, 0, 2.2);

  const outerMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      uniform float uTime;
      uniform float uIntensity;
      void main() {
        vUv = uv;
        vec3 p = position;
        float axial = 1.0 - uv.y; // 0 at nozzle -> 1 at tail tip
        float wobble = sin(uTime * 52.0 + p.z * 3.8) * 0.025 * axial * uIntensity;
        p.x += wobble;
        p.y += cos(uTime * 46.0 + p.z * 4.2) * 0.02 * axial * uIntensity;
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vViewPos = -mvPos.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uOuterColor;
      uniform vec3 uCoreColor;
      uniform vec3 uTipColor;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;

      void main() {
        // vUv.y == 1 at nozzle lip (after rotateX), 0 at tip
        float axial = clamp(1.0 - vUv.y, 0.0, 1.0);

        // Soft edge fade using view-normal angle (volumetric look)
        float ndv = abs(dot(normalize(vNormal), normalize(vViewPos)));
        float edge = pow(ndv, 1.4);

        // Animated Mach shock diamonds along exhaust axis
        float wave = sin(axial * 24.0 - uTime * 38.0);
        float diamonds = pow(max(wave, 0.0), 5.0) * (1.0 - axial * 0.75);

        // High-frequency combustion flicker
        float flicker = 0.88 + 0.12 * sin(uTime * 71.0 + axial * 14.0);

        // Fade smoothly toward tail tip and slightly at the very lip
        float fadeOut = pow(1.0 - axial, 1.35);
        float fadeIn = smoothstep(0.0, 0.07, axial);

        vec3 col = mix(uOuterColor, uTipColor, smoothstep(0.25, 1.0, axial));
        col = mix(col, uCoreColor, clamp(diamonds * 1.15 + (1.0 - axial) * 0.55, 0.0, 1.0));

        float alpha = (fadeOut * (0.45 + 0.55 * fadeIn) * edge * 0.85 + diamonds * 0.35 * fadeOut)
          * flicker
          * clamp(uIntensity, 0.25, 1.35);

        gl_FragColor = vec4(col * (1.1 + diamonds * 0.9), clamp(alpha, 0.0, 0.95));
      }
    `,
  });

  // Inner bright core cone
  const innerGeo = new THREE.ConeGeometry(0.24, 2.3, 12, 1, true);
  innerGeo.rotateX(Math.PI / 2);
  innerGeo.translate(0, 0, 1.15);

  const innerMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uCoreColor;
      uniform vec3 uOuterColor;
      varying vec2 vUv;
      void main() {
        float axial = clamp(1.0 - vUv.y, 0.0, 1.0);
        float flicker = 0.9 + 0.1 * sin(uTime * 65.0 - axial * 18.0);
        float alpha = pow(1.0 - axial, 1.6) * flicker * clamp(uIntensity * 0.95, 0.2, 1.0);
        vec3 col = mix(uCoreColor, uOuterColor, axial * 0.7) * 1.45;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  // Glowing nozzle core disc
  const discGeo = new THREE.CircleGeometry(0.32, 16);
  const discMat = new THREE.MeshBasicMaterial({
    color: coreColor,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const makeNozzle = (): THREE.Group => {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(outerGeo, outerMat);
    const inner = new THREE.Mesh(innerGeo, innerMat);
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.position.z = 0.04;
    g.add(outer);
    g.add(inner);
    g.add(disc);
    return g;
  };

  const left = makeNozzle();
  const right = makeNozzle();

  const update = (timeSec: number, throttle: number, afterburner: boolean) => {
    uniforms.uTime.value = timeSec;
    const targetIntensity = afterburner ? 1.25 : 0.42 + throttle * 0.42;
    uniforms.uIntensity.value = targetIntensity;

    const flicker = 0.95 + Math.sin(timeSec * 58.0) * 0.05;
    const lenScale = (afterburner ? 1.48 : 0.52 + throttle * 0.42) * flicker;
    const radScale = afterburner ? 1.12 : 0.88;
    left.scale.set(radScale, radScale, lenScale);
    right.scale.set(radScale, radScale, lenScale);
  };

  return { left, right, update };
}
